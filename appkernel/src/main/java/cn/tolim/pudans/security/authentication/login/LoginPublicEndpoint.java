package cn.tolim.pudans.security.authentication.login;

import cn.tolim.pudans.security.contract.AuthProvider;
import cn.tolim.pudans.core.user.Accounts;
import cn.tolim.pudans.core.rbac.permission.UiPermissions;
import cn.tolim.pudans.extension.contract.endpoint.CustomEndpoint;
import cn.tolim.pudans.extension.contract.ApiGroups;
import cn.tolim.pudans.extension.contract.GroupVersion;
import cn.tolim.pudans.infra.properties.SecurityProperties;
import cn.tolim.pudans.infra.setting.InitializationStateGetter;
import cn.tolim.pudans.infra.setting.SecurityParameters;
import cn.tolim.pudans.security.authentication.AuthProviders;
import cn.tolim.pudans.security.captcha.Captchas;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Set;
import lombok.RequiredArgsConstructor;
import org.springdoc.webflux.core.fn.SpringdocRouteBuilder;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.authentication.AuthenticationTrustResolver;
import org.springframework.security.authentication.AuthenticationTrustResolverImpl;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.ReactiveSecurityContextHolder;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.reactive.function.server.RouterFunction;
import org.springframework.web.reactive.function.server.ServerRequest;
import org.springframework.web.reactive.function.server.ServerResponse;
import reactor.core.publisher.Mono;

// 公开登录契约：当前会话、已启用的 OAuth2 提供方以及首次运行状态。
@Component
@RequiredArgsConstructor
public class LoginPublicEndpoint implements CustomEndpoint {

    private static final String FEISHU_PROVIDER = "feishu";

    private static final String FEISHU_AUTHORIZATION_PATH =
            ApiGroups.API_PREFIX + "/oauth2/authorization/feishu";

    private final SecurityProperties securityProperties;

    private final Accounts accounts;

    private final AuthProviders authProviders;

    private final SecurityParameters securitySettings;

    private final Captchas captchas;

    private final InitializationStateGetter initializationStateGetter;

    private final UiPermissions uiPermissionService;

    private final AuthenticationTrustResolver trustResolver = new AuthenticationTrustResolverImpl();

    // 声明登录公开接口归属的接口版本。
    @Override
    public GroupVersion groupVersion() {
        return GroupVersion.parseAPIVersion(ApiGroups.API_VERSION);
    }

    // 注册会话、登录提供方与登录状态三个公开路由。
    @Override
    public RouterFunction<ServerResponse> endpoint() {
        final var tag = "LoginV1alpha1";
        return SpringdocRouteBuilder.route()
                .GET("/login/session", this::session, builder -> builder.operationId("getLoginSession")
                        .description("Returns the current browser session for the auth application.")
                        .tag(tag)
                        .response(org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder()
                                .implementation(SessionView.class)))
                .GET("/login/providers", this::providers, builder -> builder.operationId("listLoginProviders")
                        .description("Lists the enabled non-form auth providers shown on the sign-in page.")
                        .tag(tag)
                        .response(org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder()
                                .implementationArray(LoginProviderView.class)))
                .GET("/login/status", this::status, builder -> builder.operationId("getLoginStatus")
                        .description("Returns the first-run state and post-login destination.")
                        .tag(tag)
                        .response(org.springdoc.core.fn.builders.apiresponse.Builder.responseBuilder()
                                .implementation(LoginStatusView.class)))
                .build();
    }

    // 已登录时返回真实会话，否则给出匿名视图。
    private Mono<ServerResponse> session(ServerRequest request) {
        return currentAuthentication(request)
                .filter(this::isSignedIn)
                .flatMap(this::signedInSession)
                .switchIfEmpty(Mono.just(SessionView.anonymous(securityProperties.getPostLoginUrl())))
                .flatMap(view -> ServerResponse.ok().bodyValue(view));
    }

    // 汇总用户资料、控制台权限与登录后跳转地址。
    private Mono<SessionView> signedInSession(Authentication authentication) {
        var username = authentication.getName();
        var user = accounts
                .getUser(username)
                .map(found -> new SessionView(
                        true,
                        username,
                        found.getSpec().getDisplayName(),
                        found.getSpec().getAvatar(),
                        securityProperties.getPostLoginUrl(),
                        "user",
                        false,
                        List.of()))
                .defaultIfEmpty(new SessionView(
                        true,
                        username,
                        username,
                        null,
                        securityProperties.getPostLoginUrl(),
                        "user",
                        false,
                        List.of()));
        return Mono.zip(
                        user,
                        uiPermissionService.uiPermissionsOf(username).defaultIfEmpty(List.of()),
                        uiPermissionService.isConsoleAccessDisallowed(username).defaultIfEmpty(false),
                        uiPermissionService.isAdministrator(username).defaultIfEmpty(false))
                .map(tuple -> new SessionView(
                        true,
                        tuple.getT1().username(),
                        tuple.getT1().displayName(),
                        tuple.getT1().avatar(),
                        securityProperties.getPostLoginUrl(),
                        tuple.getT4() ? "admin" : "user",
                        tuple.getT3(),
                        tuple.getT2()));
    }

    // 返回登录页展示的已启用非表单登录方式。
    private Mono<ServerResponse> providers(ServerRequest request) {
        return authProviders
                .getEnabledProviders()
                .filter(provider -> !AuthProvider.AuthType.FORM.equals(provider.getSpec().getAuthType()))
                .filter(provider -> StringUtils.hasText(provider.getSpec().getAuthenticationUrl()))
                .map(provider -> new LoginProviderView(
                        provider.getMetadata().getName(),
                        provider.getSpec().getDisplayName(),
                        provider.getSpec().getLogo(),
                        provider.getSpec().getAuthenticationUrl(),
                        provider.getSpec().getHelpPage()))
                .collectList()
                .map(this::mergeConfiguredProviders)
                .flatMap(views -> ServerResponse.ok().bodyValue(views));
    }

    // 合并配置来源并剔除无法跳转的提供方条目。
    private List<LoginProviderView> mergeConfiguredProviders(List<LoginProviderView> views) {
        var providers = new LinkedHashMap<String, LoginProviderView>();
        views.forEach(view -> providers.put(view.name(), view));
        var configuredNames = new HashSet<String>();

        securitySettings.oauth2Providers().forEach(provider -> {
            var name = provider.getRegistrationId();
            if (FEISHU_PROVIDER.equals(name)) {
                return;
            }
            configuredNames.add(name);
            var existing = providers.get(name);
            providers.put(name, new LoginProviderView(
                    name,
                    displayName(provider.getDisplayName(), name),
                    existing == null ? provider.getLogo() : existing.logo(),
                    "/oauth2/authorization/" + name,
                    existing == null ? null : existing.helpPage()));
        });
        securitySettings.oidcProviders().forEach(provider -> {
            var name = provider.getRegistrationId();
            if (FEISHU_PROVIDER.equals(name)) {
                return;
            }
            configuredNames.add(name);
            var existing = providers.get(name);
            providers.put(name, new LoginProviderView(
                    name,
                    displayName(provider.getDisplayName(), name),
                    existing == null ? null : existing.logo(),
                    "/oauth2/authorization/" + name,
                    existing == null ? null : existing.helpPage()));
        });
        if (securitySettings.feishu().isConfigured()) {
            configuredNames.add(FEISHU_PROVIDER);
            var existing = providers.get(FEISHU_PROVIDER);
            providers.put(FEISHU_PROVIDER, new LoginProviderView(
                    FEISHU_PROVIDER,
                    "飞书",
                    existing == null ? null : existing.logo(),
                    FEISHU_AUTHORIZATION_PATH,
                    existing == null ? null : existing.helpPage()));
        }

        return providers.values().stream()
                .filter(provider -> isReachable(provider, configuredNames))
                .sorted(Comparator.comparing(LoginProviderView::displayName, String.CASE_INSENSITIVE_ORDER)
                        .thenComparing(LoginProviderView::name))
                .toList();
    }

    // 仅保留已配置或指向外部地址的提供方。
    private static boolean isReachable(LoginProviderView provider, Set<String> configuredNames) {
        if (configuredNames.contains(provider.name())) {
            return true;
        }
        var authenticationUrl = provider.authenticationUrl();
        if (authenticationUrl == null) {
            return false;
        }
        return !authenticationUrl.startsWith("/oauth2/authorization/");
    }

    // 展示名缺失时回退为注册标识。
    private static String displayName(String displayName, String fallback) {
        return StringUtils.hasText(displayName) ? displayName : fallback;
    }

    // 返回首次运行状态与登录页所需的开关信息。
    private Mono<ServerResponse> status(ServerRequest request) {
        var setupRequired = initializationStateGetter.setupRequired().defaultIfEmpty(false);
        var captchaEnabled = captchas.loginEnabled().defaultIfEmpty(false);
        return Mono.zip(setupRequired, captchaEnabled)
                .map(state -> new LoginStatusView(
                        state.getT1(),
                        securityProperties.getPostLoginUrl(),
                        securitySettings.isRsaLoginEncryptionEnabled(),
                        state.getT2()))
                .flatMap(view -> ServerResponse.ok().bodyValue(view));
    }

    // 优先使用请求主体，回退到安全上下文。
    private Mono<Authentication> currentAuthentication(ServerRequest request) {
        return request
                .principal()
                .filter(Authentication.class::isInstance)
                .cast(Authentication.class)
                .switchIfEmpty(ReactiveSecurityContextHolder.getContext()
                        .mapNotNull(SecurityContext::getAuthentication));
    }

    // 排除匿名与未认证身份，仅认定真实登录。
    private boolean isSignedIn(Authentication authentication) {
        return trustResolver.isAuthenticated(authentication)
                && !trustResolver.isAnonymous(authentication)
                && !(authentication instanceof AnonymousAuthenticationToken);
    }

    public record SessionView(
            boolean authenticated,
            String username,
            String displayName,
            String avatar,
            String redirectUrl,
            String role,
            boolean consoleAccessDisallowed,
            List<String> uiPermissions) {
        // 未登录时返回仅含跳转地址的匿名视图。
        static SessionView anonymous(String redirectUrl) {
            return new SessionView(false, null, null, null, redirectUrl, "user", false, List.of());
        }
    }

    public record LoginProviderView(
            String name, String displayName, String logo, String authenticationUrl, String helpPage) {}

    public record LoginStatusView(
            boolean setupRequired,
            String postLoginUrl,
            boolean rsaEncryptionEnabled,
            boolean loginCaptchaEnabled) {}
}

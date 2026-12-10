package cn.tolim.pudans.infra.feishu;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.lark.oapi.core.response.RawResponse;
import com.lark.oapi.service.auth.v3.model.InternalTenantAccessTokenResp;
import com.lark.oapi.service.contact.v3.model.AvatarInfo;
import com.lark.oapi.service.contact.v3.model.ChildrenDepartmentResp;
import com.lark.oapi.service.contact.v3.model.ChildrenDepartmentRespBody;
import com.lark.oapi.service.contact.v3.model.Department;
import com.lark.oapi.service.contact.v3.model.FindByDepartmentUserResp;
import com.lark.oapi.service.contact.v3.model.FindByDepartmentUserRespBody;
import com.lark.oapi.service.contact.v3.model.User;
import java.nio.charset.StandardCharsets;
import java.util.List;
import org.junit.jupiter.api.Test;

class FeishuSdkClientTest {

    @Test
    void readsTheTopLevelTenantAccessToken() {
        var response =
                response(0, "ok", "{\"code\":0,\"msg\":\"ok\",\"tenant_access_token\":\"t-123\",\"expire\":7200}");

        assertThat(FeishuSdkClient.requireTenantAccessToken(response)).isEqualTo("t-123");
    }

    @Test
    void reportsThePlatformErrorWhenTheTokenIsMissing() {
        var response = response(10003, "invalid param", "{\"code\":10003,\"data\":{},\"msg\":\"invalid param\"}");

        assertThatThrownBy(() -> FeishuSdkClient.requireTenantAccessToken(response))
                .isInstanceOf(FeishuSdkClient.FeishuSdkException.class)
                .hasMessage("飞书租户访问令牌请求失败: 10003 invalid param");
    }

    @Test
    void mapsTheContactUserPage() {
        var avatar = new AvatarInfo();
        avatar.setAvatar640("https://example.com/avatar.png");
        var user = new User();
        user.setOpenId("open-1");
        user.setUnionId("union-1");
        user.setName("张三");
        user.setEmail("zhang@example.com");
        user.setMobile("13800000000");
        user.setAvatar(avatar);
        var body = new FindByDepartmentUserRespBody();
        body.setItems(new User[] {user});
        body.setHasMore(true);
        body.setPageToken("next-1");
        var response = new FindByDepartmentUserResp();
        response.setCode(0);
        response.setMsg("ok");
        response.setData(body);

        var page = FeishuSdkClient.toContactPage(response);

        assertThat(page.items()).singleElement().satisfies(item -> {
            assertThat(item.openId()).isEqualTo("open-1");
            assertThat(item.unionId()).isEqualTo("union-1");
            assertThat(item.name()).isEqualTo("张三");
            assertThat(item.email()).isEqualTo("zhang@example.com");
            assertThat(item.phone()).isEqualTo("13800000000");
            assertThat(item.avatar()).isEqualTo("https://example.com/avatar.png");
        });
        assertThat(page.pageToken()).isEqualTo("next-1");
        assertThat(page.hasMore()).isTrue();
    }

    @Test
    void reportsThePlatformErrorWhenTheContactUserPageFails() {
        var response = new FindByDepartmentUserResp();
        response.setCode(40003);
        response.setMsg("invalid param");

        assertThatThrownBy(() -> FeishuSdkClient.toContactPage(response))
                .isInstanceOf(FeishuSdkClient.FeishuSdkException.class)
                .hasMessage("飞书通讯录列表请求失败: 40003 invalid param");
    }

    @Test
    void mapsTheDepartmentPage() {
        var department = new Department();
        department.setOpenDepartmentId("od-1");
        var body = new ChildrenDepartmentRespBody();
        body.setItems(new Department[] {department});
        body.setHasMore(true);
        body.setPageToken("next-1");
        var response = new ChildrenDepartmentResp();
        response.setCode(0);
        response.setMsg("ok");
        response.setData(body);

        var page = FeishuSdkClient.toDepartmentPage(response);

        assertThat(page.items()).containsExactly("od-1");
        assertThat(page.pageToken()).isEqualTo("next-1");
        assertThat(page.hasMore()).isTrue();
    }

    @Test
    void reportsThePlatformErrorWhenTheDepartmentPageFails() {
        var response = new ChildrenDepartmentResp();
        response.setCode(40004);
        response.setMsg("no dept authority error");

        assertThatThrownBy(() -> FeishuSdkClient.toDepartmentPage(response))
                .isInstanceOf(FeishuSdkClient.FeishuSdkException.class)
                .hasMessage("飞书子部门列表请求失败: 40004 no dept authority error");
    }

    @Test
    void mergesContactUsersWithoutDuplicates() {
        var first = new FeishuSdkClient.ContactPage(
                List.of(
                        new FeishuSdkClient.UserInfo(
                                "open-1", "union-1", "张三", null, null, null),
                        new FeishuSdkClient.UserInfo(
                                "open-2", "union-2", "李四", null, null, null)),
                null,
                false);
        var second = new FeishuSdkClient.ContactPage(
                List.of(
                        new FeishuSdkClient.UserInfo(
                                "open-1", "union-1", "张三", null, null, null),
                        new FeishuSdkClient.UserInfo(
                                "open-3", null, "王五", null, null, null)),
                null,
                false);

        var users = FeishuSdkClient.mergeContactUsers(List.of(first, second));

        assertThat(users).extracting(FeishuSdkClient.UserInfo::openId)
                .containsExactly("open-1", "open-2", "open-3");
    }

    private static InternalTenantAccessTokenResp response(int code, String msg, String body) {
        var raw = new RawResponse();
        raw.setBody(body.getBytes(StandardCharsets.UTF_8));
        var response = new InternalTenantAccessTokenResp();
        response.setCode(code);
        response.setMsg(msg);
        response.setRawResponse(raw);
        return response;
    }
}

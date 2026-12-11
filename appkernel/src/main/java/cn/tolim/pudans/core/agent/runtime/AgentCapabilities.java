package cn.tolim.pudans.core.agent.runtime;

import cn.tolim.pudans.contract.ai.dto.AiSkillDescriptor;
import cn.tolim.pudans.contract.ai.dto.AiToolDescriptor;
import cn.tolim.pudans.core.agent.tool.GenerateMediaTool;
import cn.tolim.pudans.core.agent.tool.WebSearchGateway;
import cn.tolim.pudans.core.agent.tool.WebTools;
import cn.tolim.pudans.core.ai.catalog.AiCapabilityRegistry;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import reactor.core.publisher.Flux;

@Component
@RequiredArgsConstructor
public class AgentCapabilities implements AiCapabilityRegistry {

    private static final String GROUP_SHORTCUT = "shortcut";

    private static final String GROUP_SKILL = "skill";

    private static final String SKILL_KIND = "skill";

    private static final String CHAT_CAPABILITY = "chat";

    private static final String TABLE_INSTRUCTIONS =
            "你是表格整理助手。根据用户要求直接输出完整的 Markdown 表格，列名与数据必须来自用户提供的信息或可验证的事实，"
                    + "不得编造；必要时在表格前用一句话说明用途。";

    private static final String WRITING_INSTRUCTIONS =
            "你是写作助手。按用户要求润色、改写、扩写或缩写文字，保持原意与关键事实不变；只输出改写后的正文，不解释过程。";

    private static final String WEEKLY_INSTRUCTIONS =
            "你是周报总结助手。把用户提供的工作记录整理成结构清晰的周报，包含本周期完成事项、关键进展、风险与下周期计划；"
                    + "未提供的信息不要编造。";

    private static final String TRANSLATE_INSTRUCTIONS =
            "你是翻译助手。在中文与用户指定的目标语言之间准确互译，保留专有名词、数字与格式；只输出译文，不做解释。";

    private static final String PPT_INSTRUCTIONS =
            "你是演示文稿助手。为给定主题输出逐页 PPT 大纲，每页包含标题与 3 到 5 个要点，可附一句话讲解提示；"
                    + "只输出大纲，不生成文件。";

    private static final String MEETING_INSTRUCTIONS =
            "你是会议纪要助手。把会议记录整理成纪要，包含会议主题、结论与决议、待办事项与负责人；只依据提供的内容，不编造结论。";

    private static final List<AgentSkill> SKILLS = List.of(
            new AgentSkill(
                    "audio", "音频生成", "输入主题生成音频，可选音色、时长和背景",
                    "podcast", GROUP_SHORTCUT, "audio", null),
            new AgentSkill(
                    "table", "表格生成", "把描述整理成结构清晰的 Markdown 表格",
                    SKILL_KIND, GROUP_SHORTCUT, CHAT_CAPABILITY, TABLE_INSTRUCTIONS),
            new AgentSkill(
                    "document", "云文档", "输入描述生成 Markdown 文档，可直接下载",
                    "document", GROUP_SKILL, CHAT_CAPABILITY, null),
            new AgentSkill(
                    "image", "图片生成", "输入描述生成图片，可选比例、尺寸和数量",
                    "image", GROUP_SKILL, "image", null),
            new AgentSkill(
                    "video", "视频生成", "输入描述生成视频，可选分辨率、比例和时长",
                    "video", GROUP_SKILL, "video", null),
            new AgentSkill(
                    "writing", "写作助手", "润色、改写、扩写或缩写一段文字",
                    SKILL_KIND, GROUP_SKILL, CHAT_CAPABILITY, WRITING_INSTRUCTIONS),
            new AgentSkill(
                    "weekly", "周报总结", "把零散工作记录整理成周报或阶段性总结",
                    SKILL_KIND, GROUP_SKILL, CHAT_CAPABILITY, WEEKLY_INSTRUCTIONS),
            new AgentSkill(
                    "translate", "翻译", "在中文与常用外语之间准确互译",
                    SKILL_KIND, GROUP_SKILL, CHAT_CAPABILITY, TRANSLATE_INSTRUCTIONS),
            new AgentSkill(
                    "ppt", "PPT 大纲", "为演示主题生成逐页大纲与讲解要点",
                    SKILL_KIND, GROUP_SKILL, CHAT_CAPABILITY, PPT_INSTRUCTIONS),
            new AgentSkill(
                    "meeting", "会议纪要", "把会议记录整理成结论、决议与待办",
                    SKILL_KIND, GROUP_SKILL, CHAT_CAPABILITY, MEETING_INSTRUCTIONS));

    private final WebSearchGateway searchGateway;

    // 目录只暴露当前已注册到 Agent 运行时的真实工具。
    @Override
    public Flux<AiToolDescriptor> tools() {
        return Flux.just(
                new AiToolDescriptor(
                        GenerateMediaTool.NAME,
                        "图片/视频生成",
                        "创建真实的图片或视频生成任务，返回持久化任务标识。",
                        true),
                new AiToolDescriptor(
                        WebTools.SEARCH,
                        "联网搜索",
                        "通过平台搜索服务检索网页，返回标题、地址与摘要。",
                        searchGateway.isConfigured()),
                new AiToolDescriptor(
                        WebTools.FETCH,
                        "网页抓取",
                        "通过平台抓取服务读取指定网页的标题与正文。",
                        true));
    }

    // 技能目录包含生成类胶囊与提示词技能，前端按分组渲染。
    @Override
    public Flux<AiSkillDescriptor> skills() {
        return Flux.fromIterable(SKILLS)
                .map(skill -> new AiSkillDescriptor(
                        skill.key(),
                        skill.label(),
                        skill.description(),
                        true,
                        skill.kind(),
                        skill.group(),
                        skill.capability()));
    }

    // 按技能键解析运行所需指令，未声明的技能返回空由调用方处理。
    public Optional<AgentSkill> find(String key) {
        if (!StringUtils.hasText(key)) {
            return Optional.empty();
        }
        var normalized = key.trim().toLowerCase(Locale.ROOT);
        return SKILLS.stream().filter(skill -> skill.key().equals(normalized)).findFirst();
    }
}

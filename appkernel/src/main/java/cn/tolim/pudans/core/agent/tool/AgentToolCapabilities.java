package cn.tolim.pudans.core.agent.tool;

import cn.tolim.pudans.contract.ai.dto.AiToolDescriptor;
import cn.tolim.pudans.core.ai.catalog.AiCapabilityRegistry;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Flux;

@Component
public class AgentToolCapabilities implements AiCapabilityRegistry {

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
                        "通过已配置的真实搜索渠道检索网页，返回标题、地址与摘要。",
                        true),
                new AiToolDescriptor(
                        WebTools.FETCH,
                        "网页抓取",
                        "通过已配置的真实抓取渠道读取指定网页的标题与正文。",
                        true));
    }
}

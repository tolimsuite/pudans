package cn.tolim.pudans.contract.agent.dto;

import cn.tolim.pudans.contract.agent.AgentTemplate;
import java.util.List;

public record AgentTemplatePage(List<AgentTemplate> items, int limit) {}

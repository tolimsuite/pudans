package cn.tolim.pudans.contract.agent.dto;

import cn.tolim.pudans.contract.agent.AgentProject;
import java.util.List;

public record AgentProjectPage(List<AgentProject> items, int limit) {}

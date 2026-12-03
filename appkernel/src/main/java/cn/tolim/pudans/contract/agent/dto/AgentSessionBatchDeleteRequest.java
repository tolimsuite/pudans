package cn.tolim.pudans.contract.agent.dto;

import java.util.List;
import java.util.UUID;

public record AgentSessionBatchDeleteRequest(List<UUID> sessionIds) {}

package cn.tolim.pudans.contract.agent.dto;

import java.util.UUID;

public record AgentSessionBatchDeleteItem(UUID sessionId, boolean deleted, String code, String message) {}

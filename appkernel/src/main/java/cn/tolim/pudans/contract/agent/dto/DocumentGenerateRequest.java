package cn.tolim.pudans.contract.agent.dto;

import java.util.UUID;

public record DocumentGenerateRequest(String prompt, String title, UUID modelId, UUID sessionId) {}

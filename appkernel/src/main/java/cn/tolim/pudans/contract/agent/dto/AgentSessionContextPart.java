package cn.tolim.pudans.contract.agent.dto;

public record AgentSessionContextPart(
        String kind,
        long tokens,
        int items) {}

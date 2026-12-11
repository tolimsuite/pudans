package cn.tolim.pudans.core.agent.runtime;

public record AgentSkill(
        String key,
        String label,
        String description,
        String kind,
        String group,
        String capability,
        String instructions) {}

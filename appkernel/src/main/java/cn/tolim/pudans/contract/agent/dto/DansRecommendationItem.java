package cn.tolim.pudans.contract.agent.dto;

public record DansRecommendationItem(
        String prompt,
        String title,
        String skillId,
        String skillLabel,
        String skillKind) {}

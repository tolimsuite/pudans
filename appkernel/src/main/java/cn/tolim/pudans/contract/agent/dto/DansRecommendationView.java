package cn.tolim.pudans.contract.agent.dto;

import java.util.List;

public record DansRecommendationView(String mode, List<DansRecommendationItem> items) {}

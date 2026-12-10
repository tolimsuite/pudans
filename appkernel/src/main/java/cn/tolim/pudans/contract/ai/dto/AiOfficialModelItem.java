package cn.tolim.pudans.contract.ai.dto;

import java.util.List;

public record AiOfficialModelItem(String capability, String provider, List<String> upstreamModelKeys) {}

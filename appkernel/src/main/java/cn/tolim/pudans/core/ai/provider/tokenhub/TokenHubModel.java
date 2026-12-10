package cn.tolim.pudans.core.ai.provider.tokenhub;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
record TokenHubModel(
        String id,
        String object,
        String name,
        Long created,
        String status) {}

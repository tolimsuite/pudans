package cn.tolim.pudans.core.ai.provider.tokenhub;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;

@JsonIgnoreProperties(ignoreUnknown = true)
record TokenHubModel(
        String id,
        String object,
        String name,
        Long created,
        String status,
        @JsonProperty("context_length") Integer contextLength,
        @JsonProperty("max_output_tokens") Integer maxOutputTokens) {}

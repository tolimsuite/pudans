package cn.tolim.pudans.core.ai.provider.dashscope;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
record DashScopeModelsResponse(String object, List<DashScopeModel> data) {

    DashScopeModelsResponse {
        data = data == null ? List.of() : List.copyOf(data);
    }
}

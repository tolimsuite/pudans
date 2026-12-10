package cn.tolim.pudans.core.ai.provider.tokenhub;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;

@JsonIgnoreProperties(ignoreUnknown = true)
record TokenHubModelsResponse(String object, List<TokenHubModel> data) {

    TokenHubModelsResponse {
        data = data == null ? List.of() : List.copyOf(data);
    }
}

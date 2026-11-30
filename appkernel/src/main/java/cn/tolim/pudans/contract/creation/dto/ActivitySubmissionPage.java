package cn.tolim.pudans.contract.creation.dto;

import cn.tolim.pudans.contract.creation.ActivitySubmission;
import java.util.List;

public record ActivitySubmissionPage(
        List<ActivitySubmission> items, String nextCursor, int limit, String emptyState) {

    public ActivitySubmissionPage(List<ActivitySubmission> items, String emptyState) {
        this(items, null, 20, emptyState);
    }
}

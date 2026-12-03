const EDITABLE_CONTENT_STATUSES = new Set(["draft", "rejected", "submitted"]);

// 已审核、上架或归档的内容只能走审核与上下架操作。
export function isEditableContentStatus(status?: string): boolean {
    return status ? EDITABLE_CONTENT_STATUSES.has(status) : false;
}

// 扩展资源共用的元数据与列表结构，供控制台各资源模块复用。
export type ExtensionMeta = {
    annotations?: Record<string, string>;
    creationTimestamp?: string;
    // 删除标记先于后台回收写入，列表据此隐藏待删除资源。
    deletionTimestamp?: string;
    labels?: Record<string, string>;
    name: string;
    version?: number;
};

export type ExtensionList<T> = {
    items?: T[];
    page?: number;
    size?: number;
    total?: number;
};

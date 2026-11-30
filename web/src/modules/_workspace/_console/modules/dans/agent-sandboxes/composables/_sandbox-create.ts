import { SandboxV1alpha1Api, axiosInstance } from "@pudans-dev/api-client";

import type { Sandbox, SandboxCreateInput } from "../../composables/_dans";

const sandboxApi = new SandboxV1alpha1Api(undefined, "", axiosInstance);

// 生成客户端未发送幂等键，创建入口在此局部补齐请求头而不改动共享 API 客户端。
export async function createSandboxWithIdempotency(
    input: SandboxCreateInput,
    idempotencyKey: string,
): Promise<Sandbox> {
    const response = await sandboxApi.createSandboxAlias(
        { sandboxCreateRequest: input },
        { headers: { "Idempotency-Key": idempotencyKey } },
    );

    return response.data as unknown as Sandbox;
}

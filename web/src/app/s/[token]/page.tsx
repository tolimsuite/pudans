import type { Metadata } from "next";

import { PublicSharePage } from "@/modules/_share/components/public-share-page";

type PublicShareRouteProps = {
    params: Promise<{ token: string }>;
};

export const metadata: Metadata = {
    title: "Pudans 分享",
    description: "Pudans 私域分享",
    referrer: "no-referrer",
    robots: {
        follow: false,
        index: false,
    },
};

export default async function PublicShareRoute({ params }: PublicShareRouteProps) {
    const { token } = await params;

    return <PublicSharePage token={token} />;
}

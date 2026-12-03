"use client";

import type { ReactNode } from "react";

import { Alert } from "tdesign-react";

import { PageBreadcrumb } from "../../../components/page-breadcrumb";
import { type ConsoleOverviewMetric, ConsolePageOverview } from "../../../components/page-overview";

type DansPageProps = {
    actions?: ReactNode;
    breadcrumbParents?: string[];
    children: ReactNode;
    description?: string;
    icon: ReactNode;
    metrics?: ConsoleOverviewMetric[];
    scopeNote?: string;
    section: string;
    showOverview?: boolean;
    title: string;
};

export function DansPage({
    actions,
    breadcrumbParents,
    children,
    description,
    icon,
    metrics = [],
    scopeNote,
    section,
    showOverview = true,
    title,
}: DansPageProps) {
    return (
        <div className="flex min-w-0 flex-col gap-4 overflow-x-hidden">
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
                <PageBreadcrumb current={title} parents={breadcrumbParents ?? ["DANS 管控", section]} />
                {!showOverview && actions ? <div className="ml-auto shrink-0">{actions}</div> : null}
            </div>
            {showOverview ? (
                <ConsolePageOverview actions={actions} icon={icon} metrics={metrics} title={title} />
            ) : null}
            {description ? <p className="m-0 text-sm text-[var(--td-text-color-secondary)]">{description}</p> : null}
            {scopeNote ? <Alert message={scopeNote} theme="warning" /> : null}
            {children}
        </div>
    );
}

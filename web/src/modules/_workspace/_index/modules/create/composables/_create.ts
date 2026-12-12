export const CREATE_SECTIONS = {
    activities: "activities",
    discover: "discover",
    templates: "templates",
} as const;

export const CREATE_PAGE_SIZE = 24;

export type CreateSection = (typeof CREATE_SECTIONS)[keyof typeof CREATE_SECTIONS];

const CREATE_SECTION_VALUES: readonly string[] = Object.values(CREATE_SECTIONS);

export const CREATE_CATEGORY_QUERY_KEY = ["index", "creation", "categories"] as const;

export const CREATE_PUBLIC_WORKS_QUERY_KEY = ["index", "creation", "public-works"] as const;

export const CREATE_MY_PUBLISHED_WORKS_QUERY_KEY = ["index", "creation", "my-published-works"] as const;

export const CREATE_RESULT_ASSETS_QUERY_KEY = ["index", "assets", "creation-results"] as const;

export const CREATE_GENERATION_RESULTS_QUERY_KEY = ["index", "creation", "generation-results-batch"] as const;

export const CREATE_GENERATION_FILE_URLS_QUERY_KEY = ["index", "creation", "generation-file-urls-batch"] as const;

export const CREATE_TEMPLATES_QUERY_ROOT = ["index", "creation", "templates"] as const;

export const CREATE_MY_TEMPLATES_QUERY_KEY = [...CREATE_TEMPLATES_QUERY_ROOT, "mine"] as const;

export const CREATE_MEDIA_FILTERS = [
    { key: "ALL", label: "全部" },
    { key: "VIDEO", label: "视频" },
    { key: "IMAGE", label: "图片" },
    { key: "AUDIO", label: "音频" },
] as const;

export type CreateMediaFilter = (typeof CREATE_MEDIA_FILTERS)[number]["key"];

export function isCreateSection(value: string): value is CreateSection {
    return CREATE_SECTION_VALUES.includes(value);
}

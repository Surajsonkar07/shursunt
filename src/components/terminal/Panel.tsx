import { cn } from "@/lib/utils";

export function Panel({
    title,
    subtitle,
    actions,
    children,
    className,
    bodyClassName,
    as: Tag = "section",
    id,
}: {
    title?: React.ReactNode;
    subtitle?: React.ReactNode;
    actions?: React.ReactNode;
    children: React.ReactNode;
    className?: string;
    bodyClassName?: string;
    as?: "section" | "div" | "article" | "aside";
    id?: string;
}) {
    const headingId = id ? `${id}-title` : undefined;
    return (
        <Tag id={id} aria-labelledby={title ? headingId : undefined} className={cn("panel flex min-w-0 flex-col", className)}>
            {(title || actions) && (
                <header className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-3 py-2 sm:px-4">
                    <div className="min-w-0">
                        {title && (
                            <h2 id={headingId} className="truncate font-sans text-[13px] font-semibold tracking-normal text-foreground">
                                {title}
                            </h2>
                        )}
                        {subtitle && <p className="truncate text-[11px] text-muted-foreground">{subtitle}</p>}
                    </div>
                    {actions && <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div>}
                </header>
            )}
            <div className={cn("min-w-0 flex-1", bodyClassName)}>{children}</div>
        </Tag>
    );
}

export function PageHeader({
    title,
    kicker,
    description,
    actions,
    meta,
}: {
    title: React.ReactNode;
    kicker?: React.ReactNode;
    description?: React.ReactNode;
    actions?: React.ReactNode;
    meta?: React.ReactNode;
}) {
    return (
        <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0">
                {kicker && <div className="label mb-1">{kicker}</div>}
                <h1 className="text-2xl font-bold sm:text-[28px]">{title}</h1>
                {description && <p className="mt-1 max-w-2xl text-[13px] text-muted-foreground">{description}</p>}
                {meta && <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
    );
}

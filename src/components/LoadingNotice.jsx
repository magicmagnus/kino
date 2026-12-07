const LoadingNotice = ({ type = "empty", text }) => (
    <div
        role={type === "loading" ? "status" : undefined}
        className="sticky left-0 mb-20 flex w-screen flex-1 flex-col items-center justify-center gap-3 text-gray-400"
    >
        {type === "loading" ? (
            <div className="size-8 animate-spin rounded-full border-4 border-neutral-600 border-t-rose-500" />
        ) : (
            <div
                role="img"
                aria-label="Filmrolle"
                className="mb-2 size-20 bg-neutral-600 sm:size-48"
                style={{
                    WebkitMask:
                        "url(/film-reel.svg) center / contain no-repeat",
                    mask: "url(/film-reel.svg) center / contain no-repeat",
                }}
            />
        )}
        <p>{text}</p>
    </div>
);

export default LoadingNotice;

import { Link } from "react-router-dom";

const NotFoundPage = () => {
    return (
        <div className="flex w-screen flex-1 items-center justify-center">
            <section className="flex h-fit max-w-[90%] flex-col items-center justify-center gap-12 rounded-3xl px-6 text-center text-white">
                {/* <i className="fas fa-exclamation-triangle mb-4 text-9xl text-rose-400"></i> */}
                <h1 className="text-4xl font-bold">
                    <i className="fa-solid fa-triangle-exclamation pr-3"></i>404
                    Not Found
                </h1>
                <div>
                    <img
                        src="/not-the-page.gif"
                        alt="This is not the page you're looking for..."
                    />
                </div>

                <Link
                    to="/"
                    className="rounded-lg bg-rose-600 px-3 py-2 text-lg font-semibold text-white hover:bg-rose-900"
                >
                    Zurück zur Startseite
                </Link>
            </section>
        </div>
    );
};

export default NotFoundPage;

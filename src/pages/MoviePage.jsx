import { Navigate } from "react-router-dom";
import { useOutletContext } from "react-router-dom";

// Data
import { useCinemaData } from "../context/CinemaDataContext";

// Components
import TopSection from "../components/TopSection";
import BottomNavBar from "../components/BottomNavBar";
import SelectionButtonContainer from "../components/SelectionButtonContainer";
import MovieSelectionButton from "../components/MovieSelectionButton";
import Footer from "../components/Footer";
import TimelineGroup from "../components/TimelineGroup";
import SEOHead from "../components/SEOHead";
import NoShowingsMessage from "../components/NoShowingsMessage";

// Hooks
import { usePageData } from "../hooks/usePageData";
import { useScrollToEarliest } from "../hooks/useScrollToEarliest";

import LoadingNotice from "../components/LoadingNotice";

const MoviePage = () => {
    // Get shared state from MainLayout
    const { isMobile, showData, filterAttributes, setFilterAttributes } =
        useOutletContext();

    const { movieView } = useCinemaData();

    // Use the unified data hook
    const {
        upcomingData,
        selectedOption,
        displayData,
        hasShowings,
        firstDate,
        setSelectedOption,
        shouldRedirect,
        redirectPath,
        waitingForLiveData,
    } = usePageData({
        rawData: movieView,
        pageType: "moviepage",
        basePath: "/movies",
        filterAttributes,
    });

    // Scroll to earliest showing when selection or filters change
    useScrollToEarliest([selectedOption, filterAttributes, hasShowings]);

    // Handle redirect for invalid URLs
    if (shouldRedirect) {
        return <Navigate to={redirectPath} replace />;
    }

    // Whatever goes where the timelines would be: a notice or the timelines themselves
    const renderMainContent = () => {
        // The slug may be newer than the snapshot: wait for the first live result
        if (waitingForLiveData) {
            return (
                <LoadingNotice
                    type="loading"
                    text="Vorstellungen werden geladen…"
                />
            );
        }

        // No data at all
        if (!displayData && upcomingData.length === 0) {
            return <LoadingNotice text="Keine Filme verfügbar" />;
        }

        // Data exists, but the filters hide everything
        if (!hasShowings) {
            return (
                <NoShowingsMessage
                    selectedOption={displayData?.title || selectedOption}
                    filterAttributes={filterAttributes}
                    onClearFilters={() => setFilterAttributes([])}
                />
            );
        }

        return displayData.dates.map((date, dateIdx) => (
            <TimelineGroup
                key={dateIdx}
                groupElement={date}
                groupElementIdx={dateIdx}
                parentGroupType="date"
                date={date.date}
            />
        ));
    };

    // Selection buttons for movies
    const movieSelectionButtons = (
        <SelectionButtonContainer
            filterAttributes={filterAttributes}
            setFilterAttributes={setFilterAttributes}
        >
            {upcomingData.map((movie, index) => (
                <MovieSelectionButton
                    key={index}
                    onClick={() => setSelectedOption(movie.slug)}
                    selected={movie.slug === selectedOption}
                    text={movie.title}
                    img={movie.posterUrl}
                />
            ))}
        </SelectionButtonContainer>
    );

    return (
        <>
            <SEOHead
                movieTitle={displayData?.title}
                movieSlug={selectedOption}
                url={`https://kinoschurke.de/movies/${selectedOption}`}
                showData={showData}
            />

            <TopSection date={firstDate} movieData={displayData}>
                {!isMobile && movieSelectionButtons}
            </TopSection>

            {/* Main Content */}
            {renderMainContent()}

            {(!isMobile || hasShowings) && (
                <Footer isMobile={isMobile} isMoviePage={true} />
            )}

            {isMobile && <BottomNavBar>{movieSelectionButtons}</BottomNavBar>}
        </>
    );
};

export default MoviePage;

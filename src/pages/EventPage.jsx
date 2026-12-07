import { Navigate } from "react-router-dom";
import { useOutletContext } from "react-router-dom";

// Data
import { useCinemaData } from "../context/CinemaDataContext";

// Components
import TopSection from "../components/TopSection";
import BottomNavBar from "../components/BottomNavBar";
import SelectionButtonContainer from "../components/SelectionButtonContainer";
import SelectionButton from "../components/SelectionButton";
import Footer from "../components/Footer";
import TimelineGroup from "../components/TimelineGroup";
import SEOHead from "../components/SEOHead";
import NoShowingsMessage from "../components/NoShowingsMessage";

// Hooks
import { usePageData } from "../hooks/usePageData";
import { useScrollToEarliest } from "../hooks/useScrollToEarliest";

import LoadingNotice from "../components/LoadingNotice";

const EventPage = () => {
    // Get shared state from MainLayout
    const { isMobile, showData, filterAttributes, setFilterAttributes } =
        useOutletContext();

    const { eventView } = useCinemaData();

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
        rawData: eventView,
        pageType: "eventpage",
        basePath: "/events",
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
        if (!displayData && !upcomingData.some((event) => event.listed)) {
            return <LoadingNotice text="Keine Events verfügbar" />;
        }

        // Data exists, but the filters hide everything
        if (!hasShowings) {
            return (
                <NoShowingsMessage
                    selectedOption={displayData?.name || selectedOption}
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

    // Selection buttons for events
    const eventSelectionButtons = (
        <SelectionButtonContainer
            filterAttributes={filterAttributes}
            setFilterAttributes={setFilterAttributes}
        >
            {upcomingData
                .filter((event) => event.listed)
                .map((event, index) => (
                    <SelectionButton
                        key={index}
                        onClick={() => setSelectedOption(event.slug)}
                        selected={event.slug === selectedOption}
                        text={event.name}
                    />
                ))}
        </SelectionButtonContainer>
    );

    return (
        <>
            <SEOHead
                eventName={displayData?.name}
                eventSlug={selectedOption}
                url={`https://kinoschurke.de/events/${selectedOption}`}
                showData={showData}
            />

            <TopSection date={firstDate} eventData={displayData}>
                {!isMobile && eventSelectionButtons}
            </TopSection>

            {/* Main Content */}
            {renderMainContent()}

            {(!isMobile || hasShowings) && <Footer isMobile={isMobile} />}

            {isMobile && <BottomNavBar>{eventSelectionButtons}</BottomNavBar>}
        </>
    );
};

export default EventPage;

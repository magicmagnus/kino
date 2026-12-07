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
import Timeline from "../components/Timeline";
import SEOHead from "../components/SEOHead";
import NoShowingsMessage from "../components/NoShowingsMessage";

// Hooks
import { usePageData } from "../hooks/usePageData";
import { useScrollToEarliest } from "../hooks/useScrollToEarliest";

// Utils
import { formatDateString } from "../utils/utils";
import LoadingNotice from "../components/LoadingNotice";

const RoomPage = () => {
    // Get shared state from MainLayout
    const { isMobile, showData, filterAttributes, setFilterAttributes } =
        useOutletContext();

    const { roomView } = useCinemaData();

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
        rawData: roomView,
        pageType: "roompage",
        basePath: "/rooms",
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
            return <LoadingNotice text="Keine Säle verfügbar" />;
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
            <Timeline
                key={dateIdx}
                schedule={date}
                scheduleIdx={dateIdx}
                isFirst={dateIdx === 0}
                isLast={dateIdx === displayData.dates.length - 1}
                title={formatDateString(date.date, true)}
                date={date.date}
            />
        ));
    };

    // Selection buttons for rooms (grouped by theater)
    const roomSelectionButtons = (
        <SelectionButtonContainer
            filterAttributes={filterAttributes}
            setFilterAttributes={setFilterAttributes}
        >
            {upcomingData.map((theater) =>
                theater.rooms.map((room, roomIndex) => (
                    <SelectionButton
                        key={`${theater.name}-${roomIndex}`}
                        onClick={() => setSelectedOption(room.slug)}
                        selected={room.slug === selectedOption}
                        text={room.name}
                    />
                )),
            )}
        </SelectionButtonContainer>
    );

    return (
        <>
            <SEOHead
                roomName={displayData?.name}
                url={`https://kinoschurke.de/rooms/${selectedOption}`}
                showData={showData}
            />

            <TopSection date={firstDate}>
                {!isMobile && roomSelectionButtons}
            </TopSection>

            {/* Main Content */}
            {renderMainContent()}

            {(!isMobile || hasShowings) && <Footer isMobile={isMobile} />}

            {isMobile && <BottomNavBar>{roomSelectionButtons}</BottomNavBar>}
        </>
    );
};

export default RoomPage;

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

// Utils
import { formatDateString } from "../utils/utils";
import LoadingNotice from "../components/LoadingNotice";

const DatePage = () => {
    // Get shared state from MainLayout
    const { isMobile, showData, filterAttributes, setFilterAttributes } =
        useOutletContext();

    // Data from the provider
    const { dateView } = useCinemaData();

    // Use the unified data hook
    const {
        upcomingData,
        availableOptions,
        selectedOption,
        displayData,
        hasShowings,
        setSelectedOption,
        shouldRedirect,
        redirectPath,
        waitingForLiveData,
    } = usePageData({
        rawData: dateView,
        pageType: "datepage",
        basePath: "/dates",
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
        if (!displayData && availableOptions.length === 0) {
            return <LoadingNotice text="Keine Vorstellungen verfügbar" />;
        }

        // Data exists, but the filters hide everything
        if (!hasShowings) {
            return (
                <NoShowingsMessage
                    selectedOption={formatDateString(selectedOption)}
                    filterAttributes={filterAttributes}
                    onClearFilters={() => setFilterAttributes([])}
                />
            );
        }

        return displayData.theaters.map((theater, theaterIdx) => (
            <TimelineGroup
                key={theaterIdx}
                groupElement={theater}
                groupElementIdx={theaterIdx}
                parentGroupType="theater"
                date={selectedOption}
            />
        ));
    };

    // Selection buttons for dates
    const dateSelectionButtons = (
        <SelectionButtonContainer
            filterAttributes={filterAttributes}
            setFilterAttributes={setFilterAttributes}
        >
            {upcomingData.map((dateItem, index) => (
                <SelectionButton
                    key={index}
                    onClick={() => setSelectedOption(dateItem.date)}
                    selected={dateItem.date === selectedOption}
                    text={formatDateString(dateItem.date, true)}
                />
            ))}
        </SelectionButtonContainer>
    );

    return (
        <>
            <SEOHead
                date={selectedOption && formatDateString(selectedOption)}
                url={`https://kinoschurke.de/dates/${selectedOption}`}
                showData={showData}
            />

            <TopSection date={selectedOption}>
                {!isMobile && dateSelectionButtons}
            </TopSection>

            {/* Main Content */}
            {renderMainContent()}

            {(!isMobile || hasShowings) && <Footer isMobile={isMobile} />}

            {isMobile && <BottomNavBar>{dateSelectionButtons}</BottomNavBar>}
        </>
    );
};

export default DatePage;

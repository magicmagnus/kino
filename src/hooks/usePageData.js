import { useMemo, useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
    removePastDates,
    extractAvailableOptions,
    findSelectedData,
    filterByAttributes,
    hasShowingsToDisplay,
    getFirstDate,
} from "../utils/dataUtils";
import { useCinemaData } from "../context/CinemaDataContext";

/**
 * Custom hook that encapsulates the common data loading and filtering logic
 * for all main pages (DatePage, RoomPage, MoviePage, EventPage)
 *
 * @param {Object} config - Configuration object
 * @param {Array} config.rawData - The view for this page from useCinemaData() (dateView, roomView, ...)
 * @param {string} config.pageType - One of: "datepage", "roompage", "moviepage", "eventpage"
 * @param {string} config.basePath - URL base path (e.g., "/dates", "/rooms")
 * @param {Array<string>} config.filterAttributes - Active language filters (language variant ids, e.g. "omdu")
 *
 * @returns {Object} - All the data and functions needed by the page
 */
export const usePageData = ({
    rawData,
    pageType,
    basePath,
    filterAttributes,
}) => {
    const params = useParams();
    const navigate = useNavigate();
    const { status } = useCinemaData();

    // Determine the URL parameter name based on pageType
    const urlParamName = {
        datepage: "dateSlug",
        roompage: "roomSlug",
        moviepage: "movieSlug",
        eventpage: "eventSlug",
    }[pageType];

    const urlSlug = params[urlParamName];

    // =========================================================================
    // STEP 1: HARD FILTER - Remove past dates (memoized, stable)
    // =========================================================================
    const upcomingData = useMemo(
        () => removePastDates(rawData, pageType),
        [rawData, pageType],
    );

    // =========================================================================
    // STEP 2: Extract available options for SelectionButtons
    // =========================================================================
    const availableOptions = useMemo(
        () => extractAvailableOptions(upcomingData, pageType),
        [upcomingData, pageType],
    );

    // The page to open when the URL names nothing valid. Hidden event pages (language and
    // technique tags) are valid options, but they have no button, so never open one by default.
    const defaultOption = useMemo(() => {
        if (pageType === "eventpage") {
            return upcomingData.find((event) => event.listed)?.slug ?? null;
        }
        return availableOptions[0] ?? null;
    }, [upcomingData, availableOptions, pageType]);

    // =========================================================================
    // STEP 3: Validate URL & Manage Selection State
    // =========================================================================

    // Check if an option is valid
    const isValidOption = (option) => {
        return option && availableOptions.includes(option);
    };

    // While the first live fetch is still running, an unknown slug may just be newer
    // than the bundled snapshot, and an empty snapshot may just be out of date.
    // Do not redirect or rewrite the URL yet.
    const waitingForLiveData =
        status === "loading" &&
        !isValidOption(urlSlug) &&
        (urlSlug !== undefined || !defaultOption);

    // Determine initial selection
    const getValidatedOption = () => {
        // While waiting for live data, keep the URL's slug: it may become valid in a moment.
        if (isValidOption(urlSlug) || waitingForLiveData) {
            return urlSlug;
        }
        return defaultOption;
    };

    const [selectedOption, setSelectedOption] = useState(getValidatedOption);
    const selectedIsValid = Boolean(isValidOption(selectedOption));

    // Sync URL → State (when URL changes externally)
    useEffect(() => {
        if (urlSlug && urlSlug !== selectedOption && isValidOption(urlSlug)) {
            setSelectedOption(urlSlug);
        }
    }, [urlSlug, availableOptions]);

    // Sync State → URL (when state changes internally)
    useEffect(() => {
        if (
            selectedOption &&
            selectedOption !== urlSlug &&
            isValidOption(selectedOption) &&
            !waitingForLiveData
        ) {
            navigate(`${basePath}/${selectedOption}`, { replace: true });
        }
    }, [
        selectedOption,
        selectedIsValid,
        basePath,
        navigate,
        waitingForLiveData,
    ]);

    // Handle case where current selection becomes invalid (e.g., data refresh)
    useEffect(() => {
        if (
            !waitingForLiveData &&
            !isValidOption(selectedOption) &&
            defaultOption
        ) {
            setSelectedOption(defaultOption);
        }
    }, [availableOptions, waitingForLiveData]);

    // =========================================================================
    // STEP 4: Extract Selected Item's Data
    // =========================================================================
    const selectedOptionData = useMemo(
        () => findSelectedData(upcomingData, selectedOption, pageType),
        [upcomingData, selectedOption, pageType],
    );

    // =========================================================================
    // STEP 5: SOFT FILTER - Apply Attribute Filters
    // =========================================================================
    const displayData = useMemo(
        () =>
            filterByAttributes(selectedOptionData, filterAttributes, pageType),
        [selectedOptionData, filterAttributes, pageType],
    );

    // =========================================================================
    // Derived Values
    // =========================================================================
    const hasShowings = useMemo(
        () => hasShowingsToDisplay(displayData, pageType),
        [displayData, pageType],
    );

    const firstDate = useMemo(
        () => getFirstDate(displayData, pageType),
        [displayData, pageType],
    );

    // Check if we need to redirect (invalid URL)
    const shouldRedirect =
        !waitingForLiveData && urlSlug !== undefined && !isValidOption(urlSlug);
    const redirectPath = defaultOption
        ? `${basePath}/${defaultOption}`
        : basePath;

    // =========================================================================
    // Return everything the page needs
    // =========================================================================
    return {
        // Data
        upcomingData, // For SelectionButtons (all valid options)
        availableOptions, // Array of valid option identifiers
        selectedOption, // Currently selected option
        selectedOptionData, // Unfiltered data for selected option
        displayData, // Filtered data ready to render

        // Derived values
        hasShowings, // Boolean: does displayData have any showings?
        firstDate, // First date in displayData (for TopSection)

        // Actions
        setSelectedOption, // Function to change selection
        isValidOption, // Function to validate an option

        // Navigation
        shouldRedirect, // Boolean: does URL need redirect?
        waitingForLiveData, // Boolean: unknown slug, first live fetch still running
        redirectPath, // Path to redirect to
        urlSlug, // Current URL parameter
    };
};

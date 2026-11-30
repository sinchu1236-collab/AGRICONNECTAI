import React, { useCallback, useEffect, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, ExternalLink, MapPin, Navigation, Search, Star } from 'lucide-react';

interface MandiMapPanelProps {
  selectedCrop?: string;
  defaultQuery?: string;
}

interface DiscoveredMandi {
  id: string;
  displayName: string;
  formattedAddress: string;
  location: { lat: number; lng: number };
  googleMapsURI: string;
  rating?: number | null;
  userRatingCount?: number | null;
}

interface PlaceSearchResult {
  id?: string;
  displayName?: string | null;
  formattedAddress?: string | null;
  location?: { lat: () => number; lng: () => number } | null;
  googleMapsURI?: string | null;
  rating?: number | null;
  userRatingCount?: number | null;
}

interface PlacesLibraryShape {
  Place: {
    searchByText: (request: {
      textQuery: string;
      fields: string[];
      maxResultCount?: number;
      locationBias?: { center: { lat: number; lng: number }; radius: number };
    }) => Promise<{ places?: PlaceSearchResult[] }>;
  };
}

const PRESET_QUERIES = [
  'APMC Agricultural Market Karnataka',
  'Kolar APMC Tomato Market',
  'Yeshwanthpur APMC Bengaluru',
  'Agricultural Cold Storage Bengaluru',
  'APMC Cash-In Kiosk & CSC Center Karnataka',
];

function MandiMarkerItem({
  place,
  selected,
  onSelect,
}: {
  place: DiscoveredMandi;
  selected: boolean;
  onSelect: (place: DiscoveredMandi) => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.location}
        title={place.displayName}
        onClick={() => onSelect(place)}
      >
        <Pin
          background={selected ? '#14231A' : '#15803D'}
          borderColor={selected ? '#15803D' : '#14532D'}
          glyphColor="#FFFFFF"
          scale={selected ? 1.25 : 1.0}
        />
      </AdvancedMarker>

      {selected && marker && (
        <InfoWindow anchor={marker} maxWidth={270} onCloseClick={() => onSelect(place)}>
          <div className="p-1 space-y-1.5 text-xs text-[#14231A]">
            <div className="font-bold text-sm">{place.displayName}</div>
            {place.formattedAddress && (
              <div className="text-[#4A5D50]">{place.formattedAddress}</div>
            )}
            {typeof place.rating === 'number' && (
              <div className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700">
                <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                {place.rating.toFixed(1)}
                {typeof place.userRatingCount === 'number' && (
                  <span className="text-[#4A5D50]">({place.userRatingCount})</span>
                )}
              </div>
            )}
            {place.googleMapsURI && (
              <div>
                <a
                  href={place.googleMapsURI}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#15803D] hover:underline pt-1"
                >
                  Open in Google Maps
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            )}
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function MapCameraSync({ selectedPlace }: { selectedPlace: DiscoveredMandi | null }) {
  const map = useMap();

  useEffect(() => {
    if (map && selectedPlace?.location) {
      map.panTo(selectedPlace.location);
      const currentZoom = map.getZoom();
      if (!currentZoom || currentZoom < 10) {
        map.setZoom(11);
      }
    }
  }, [map, selectedPlace]);

  return null;
}

function MandiMapInner({ selectedCrop, defaultQuery }: MandiMapPanelProps) {
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');

  const initialQuery =
    defaultQuery ||
    (selectedCrop ? `APMC ${selectedCrop} Market Karnataka` : PRESET_QUERIES[0]);

  const [query, setQuery] = useState(initialQuery);
  const [places, setPlaces] = useState<DiscoveredMandi[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<DiscoveredMandi | null>(null);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoMessage, setGeoMessage] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  useEffect(() => {
    if (apiStatus === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [apiStatus]);

  const runSearch = useCallback(
    async (textQuery: string, biasCoords?: { lat: number; lng: number } | null) => {
      if (!placesLib || !textQuery.trim()) return;
      setSearching(true);
      setSearchError('');
      try {
        const PlaceClass = (placesLib as unknown as PlacesLibraryShape).Place;
        const { places: found } = await PlaceClass.searchByText({
          textQuery: textQuery.trim(),
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'googleMapsURI',
            'rating',
            'userRatingCount',
          ],
          maxResultCount: 8,
          ...(biasCoords ? { locationBias: { center: biasCoords, radius: 50000 } } : {}),
        });

        const mapped: DiscoveredMandi[] = (found || [])
          .filter((p) => Boolean(p.location && p.displayName))
          .map((p, index) => ({
            id: p.id || `place-${index}`,
            displayName: p.displayName || '',
            formattedAddress: p.formattedAddress || '',
            location: {
              lat: p.location!.lat(),
              lng: p.location!.lng(),
            },
            googleMapsURI:
              p.googleMapsURI ||
              (p.id ? `https://www.google.com/maps/place/?q=place_id:${p.id}` : ''),
            rating: p.rating ?? null,
            userRatingCount: p.userRatingCount ?? null,
          }));

        setPlaces(mapped);
        setSelectedPlace(mapped[0] || null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('429') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('Quota')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError(
          'Unable to query Google Maps Places API (New) right now. Check API key quota or try another search.'
        );
      } finally {
        setSearching(false);
      }
    },
    [placesLib]
  );

  useEffect(() => {
    if (placesLib) {
      const nextQuery =
        defaultQuery ||
        (selectedCrop ? `APMC ${selectedCrop} Market Karnataka` : PRESET_QUERIES[0]);
      setQuery(nextQuery);
      runSearch(nextQuery, userCoords);
    }
  }, [placesLib, selectedCrop, defaultQuery, runSearch, userCoords]);

  const handleLocateMe = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGeoMessage('Browser geolocation unavailable.');
      return;
    }
    setGeoMessage('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const nextCoords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setUserCoords(nextCoords);
        setGeoMessage('Biased to your GPS location');
        runSearch(query, nextCoords);
      },
      () => {
        setGeoMessage('Location permission denied.');
      },
      { timeout: 6000 }
    );
  };

  return (
    <div className="rounded-xl border border-[#E2E8DF] bg-white overflow-hidden">
      <div className="px-6 py-4 border-b border-[#E2E8DF] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold text-[#14231A] flex items-center gap-2">
            <MapPin className="h-4 w-4 text-[#15803D]" />
            Live APMC Mandis, Cold Storages &amp; Cash-In Kiosks
          </h3>
          <p className="text-xs text-[#4A5D50]">
            Real Google Maps Platform data via Places API (New) — click any pin for details and directions
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runSearch(query, userCoords);
          }}
          className="flex flex-wrap items-center gap-2 w-full lg:w-auto"
        >
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search APMC mandi, cold storage, or kiosk..."
            className="flex-1 lg:w-64 rounded-lg border border-[#E2E8DF] px-3 py-1.5 text-xs focus:border-[#15803D] focus:outline-none"
          />
          <button
            type="button"
            onClick={handleLocateMe}
            title="Bias search to your current location"
            className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8DF] bg-[#F7F8F5] px-2.5 py-1.5 text-xs font-medium text-[#14231A] hover:border-[#15803D] whitespace-nowrap"
          >
            <Compass className="h-3.5 w-3.5 text-[#15803D]" />
            Near Me
          </button>
          <button
            type="submit"
            disabled={searching || !placesLib}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#15803D] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166534] disabled:opacity-50 whitespace-nowrap"
          >
            <Search className="h-3.5 w-3.5" />
            {searching ? 'Searching...' : 'Find'}
          </button>
        </form>
      </div>

      {/* Quick Query Chips */}
      <div className="px-6 py-2.5 bg-[#F7F8F5] border-b border-[#E2E8DF] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {PRESET_QUERIES.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setQuery(preset);
                runSearch(preset, userCoords);
              }}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                query === preset
                  ? 'border-[#15803D] bg-white text-[#14231A]'
                  : 'border-[#E2E8DF] bg-white/70 text-[#4A5D50] hover:text-[#14231A]'
              }`}
            >
              {preset}
            </button>
          ))}
        </div>
        {geoMessage && <span className="text-[11px] text-[#15803D] font-medium">{geoMessage}</span>}
      </div>

      {apiStatus === APILoadingStatus.AUTH_FAILURE && (
        <div className="p-4 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
          Google Maps demo quota or API key authorization limit reached. Check the top banner for upgrade instructions.
        </div>
      )}

      {searchError && (
        <div className="p-3 bg-amber-50 border-b border-amber-200 text-xs text-amber-900">
          {searchError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <div className="lg:col-span-8 min-h-[380px]">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={{ lat: 13.0, lng: 77.5 }}
            defaultZoom={8}
            gestureHandling="greedy"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '380px' }}
          >
            <MapCameraSync selectedPlace={selectedPlace} />
            {userCoords && (
              <AdvancedMarker position={userCoords} title="Your Location">
                <Pin background="#2563EB" borderColor="#1D4ED8" glyphColor="#FFFFFF" scale={0.9} />
              </AdvancedMarker>
            )}
            {places.map((place) => (
              <MandiMarkerItem
                key={place.id}
                place={place}
                selected={selectedPlace?.id === place.id}
                onSelect={(p) =>
                  setSelectedPlace((prev) => (prev?.id === p.id ? null : p))
                }
              />
            ))}
          </GoogleMap>
        </div>

        <div className="lg:col-span-4 border-t lg:border-t-0 lg:border-l border-[#E2E8DF] max-h-[380px] overflow-y-auto divide-y divide-[#E2E8DF] bg-white">
          {places.length === 0 ? (
            <div className="p-6 text-xs text-[#4A5D50] text-center">
              {searching
                ? 'Fetching Google Maps locations...'
                : 'Search for an APMC market or agricultural hub to view Google Maps results.'}
            </div>
          ) : (
            places.map((place) => {
              const isSelected = selectedPlace?.id === place.id;
              return (
                <div
                  key={place.id}
                  className={`p-3.5 cursor-pointer transition-colors ${
                    isSelected ? 'bg-emerald-50/70' : 'hover:bg-[#F7F8F5]'
                  }`}
                  onClick={() => setSelectedPlace(place)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-semibold text-[#14231A]">
                      {place.displayName}
                    </div>
                    <Navigation className="h-3.5 w-3.5 text-[#15803D] shrink-0 mt-0.5" />
                  </div>
                  {place.formattedAddress && (
                    <div className="text-xs text-[#4A5D50] mt-1">{place.formattedAddress}</div>
                  )}
                  <div className="flex items-center justify-between gap-2 mt-2">
                    {place.googleMapsURI && (
                      <a
                        href={place.googleMapsURI}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D] hover:underline"
                      >
                        Directions on Google Maps
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                    {typeof place.rating === 'number' && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono-nums text-amber-700">
                        <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                        {place.rating.toFixed(1)}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export const MandiMapPanel: React.FC<MandiMapPanelProps> = ({ selectedCrop, defaultQuery }) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  if (!apiKey) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-xs text-amber-900">
        Google Maps API key (<code>VITE_GOOGLE_MAPS_API_KEY</code>) is not configured yet.
      </div>
    );
  }

  return (
    <APIProvider apiKey={apiKey} libraries={['places', 'marker']} language="en" region="IN">
      <MandiMapInner selectedCrop={selectedCrop} defaultQuery={defaultQuery} />
    </APIProvider>
  );
};

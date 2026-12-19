import {
  CURATED_PLACES,
  DESTINATION_LOCAL_EXTRAS,
} from './sampleData';
import type {
  DestinationId,
  DestinationLocationRecord,
  GeoCoordinates,
  ItineraryItem,
  PlaceLocationRecord,
} from '../types/trip';

/**
 * Verified OpenStreetMap coordinates for all 5 curated destinations.
 * Verified via Nominatim / Overpass lookup so zero runtime geocoding is required.
 */
export const DESTINATION_COORDINATES: Record<DestinationId, DestinationLocationRecord> = {
  jaipur: {
    destinationId: 'jaipur',
    name: 'Jaipur',
    lat: 26.915458,
    lng: 75.818982,
    defaultZoom: 12,
  },
  rishikesh: {
    destinationId: 'rishikesh',
    name: 'Rishikesh',
    lat: 30.108654,
    lng: 78.291619,
    defaultZoom: 12,
  },
  goa: {
    destinationId: 'goa',
    name: 'Goa',
    lat: 15.498995,
    lng: 73.828214,
    defaultZoom: 10,
  },
  manali: {
    destinationId: 'manali',
    name: 'Manali',
    lat: 32.245461,
    lng: 77.187293,
    defaultZoom: 12,
  },
  udaipur: {
    destinationId: 'udaipur',
    name: 'Udaipur',
    lat: 24.578721,
    lng: 73.686257,
    defaultZoom: 13,
  },
};

/**
 * Verified OpenStreetMap coordinates for all 40 curated places
 * (30 primary CURATED_PLACES + 10 DESTINATION_LOCAL_EXTRAS).
 */
export const PLACE_COORDINATES: Record<string, PlaceLocationRecord> = {
  // Jaipur (8)
  'jai-amber': {
    placeId: 'jai-amber',
    name: 'Amber Fort & Maota Lake',
    destinationId: 'jaipur',
    lat: 26.986073,
    lng: 75.85008,
  },
  'jai-panna': {
    placeId: 'jai-panna',
    name: 'Panna Meena Ka Kund',
    destinationId: 'jaipur',
    lat: 26.991208,
    lng: 75.851227,
  },
  'jai-nahargarh': {
    placeId: 'jai-nahargarh',
    name: 'Nahargarh Fort Sunset Ridge',
    destinationId: 'jaipur',
    lat: 26.94009,
    lng: 75.81691,
  },
  'jai-bapu': {
    placeId: 'jai-bapu',
    name: 'Bapu Bazaar & Masala Chowk',
    destinationId: 'jaipur',
    lat: 26.916464,
    lng: 75.822775,
  },
  'jai-hawa': {
    placeId: 'jai-hawa',
    name: 'Hawa Mahal & Johari Heritage Walk',
    destinationId: 'jaipur',
    lat: 26.923932,
    lng: 75.826865,
  },
  'jai-jantar': {
    placeId: 'jai-jantar',
    name: 'Jantar Mantar Astronomical Courtyard',
    destinationId: 'jaipur',
    lat: 26.924769,
    lng: 75.8245,
  },
  'extra-jai-albert': {
    placeId: 'extra-jai-albert',
    name: 'Albert Hall Museum Evening Facade',
    destinationId: 'jaipur',
    lat: 26.911693,
    lng: 75.819502,
  },
  'extra-jai-lassi': {
    placeId: 'extra-jai-lassi',
    name: 'MI Road Lassiwala & Kachori Stop',
    destinationId: 'jaipur',
    lat: 26.916432,
    lng: 75.80854,
  },

  // Rishikesh (8)
  'ris-jhula': {
    placeId: 'ris-jhula',
    name: 'Lakshman Jhula & Tapovan Walk',
    destinationId: 'rishikesh',
    lat: 30.1312,
    lng: 78.3292,
  },
  'ris-rafting': {
    placeId: 'ris-rafting',
    name: 'Shivpuri 16km Ganga Rafting',
    destinationId: 'rishikesh',
    lat: 30.138076,
    lng: 78.392172,
  },
  'ris-neer': {
    placeId: 'ris-neer',
    name: 'Neer Garh Waterfall Trek',
    destinationId: 'rishikesh',
    lat: 30.1394,
    lng: 78.3396,
  },
  'ris-triveni': {
    placeId: 'ris-triveni',
    name: 'Triveni Ghat Evening Aarti & Chotiwala',
    destinationId: 'rishikesh',
    lat: 30.103608,
    lng: 78.30486,
  },
  'ris-beatles': {
    placeId: 'ris-beatles',
    name: 'Chaurasi Kutia (Beatles Ashram) Walk',
    destinationId: 'rishikesh',
    lat: 30.11116,
    lng: 78.31215,
  },
  'ris-ramjhula': {
    placeId: 'ris-ramjhula',
    name: 'Ram Jhula & Parmarth Ghat Sunset',
    destinationId: 'rishikesh',
    lat: 30.1236,
    lng: 78.3143,
  },
  'extra-ris-ganga-walk': {
    placeId: 'extra-ris-ganga-walk',
    name: 'Marine Drive Riverside Sand Beach',
    destinationId: 'rishikesh',
    lat: 30.0693,
    lng: 78.4709,
  },
  'extra-ris-cafe': {
    placeId: 'extra-ris-cafe',
    name: 'Tapovan Riverside Hostel Cafe Trail',
    destinationId: 'rishikesh',
    lat: 30.129922,
    lng: 78.319349,
  },

  // Goa (8)
  'goa-palolem': {
    placeId: 'goa-palolem',
    name: 'Palolem Crescent Cove & Kayaking',
    destinationId: 'goa',
    lat: 15.009308,
    lng: 74.024229,
  },
  'goa-chapora': {
    placeId: 'goa-chapora',
    name: 'Chapora Fort & Vagator Cliffs',
    destinationId: 'goa',
    lat: 15.605977,
    lng: 73.736311,
  },
  'goa-fontainhas': {
    placeId: 'goa-fontainhas',
    name: 'Fontainhas Latin Quarter Walk',
    destinationId: 'goa',
    lat: 15.496656,
    lng: 73.831081,
  },
  'goa-anjuna': {
    placeId: 'goa-anjuna',
    name: 'Anjuna Flea Market & Coastal Shack',
    destinationId: 'goa',
    lat: 15.576391,
    lng: 73.743977,
  },
  'goa-aguada': {
    placeId: 'goa-aguada',
    name: 'Fort Aguada Lighthouse & Promenade',
    destinationId: 'goa',
    lat: 15.492387,
    lng: 73.773598,
  },
  'goa-cola': {
    placeId: 'goa-cola',
    name: 'Cabo de Rama & Cola Bay Viewpoint',
    destinationId: 'goa',
    lat: 15.087411,
    lng: 73.919927,
  },
  'extra-goa-oldgoa': {
    placeId: 'extra-goa-oldgoa',
    name: 'Old Goa Basilica & Se Cathedral Walk',
    destinationId: 'goa',
    lat: 15.500696,
    lng: 73.911704,
  },
  'extra-goa-dona': {
    placeId: 'extra-goa-dona',
    name: 'Dona Paula Jetty & Miramar Sunset',
    destinationId: 'goa',
    lat: 15.450527,
    lng: 73.803064,
  },

  // Manali (8)
  'man-solang': {
    placeId: 'man-solang',
    name: 'Solang Valley & Alpine Stream Trail',
    destinationId: 'manali',
    lat: 32.316096,
    lng: 77.156557,
  },
  'man-jogini': {
    placeId: 'man-jogini',
    name: 'Jogini Falls Forest Hike',
    destinationId: 'manali',
    lat: 32.276744,
    lng: 77.190554,
  },
  'man-hadimba': {
    placeId: 'man-hadimba',
    name: 'Hadimba Devi Cedar Temple',
    destinationId: 'manali',
    lat: 32.248385,
    lng: 77.180986,
  },
  'man-oldmanali': {
    placeId: 'man-oldmanali',
    name: 'Old Manali Cafe Lane & Mall Road',
    destinationId: 'manali',
    lat: 32.255158,
    lng: 77.176593,
  },
  'man-vashisht': {
    placeId: 'man-vashisht',
    name: 'Vashisht Hot Springs & Village Walk',
    destinationId: 'manali',
    lat: 32.266859,
    lng: 77.187592,
  },
  'man-vanvihar': {
    placeId: 'man-vanvihar',
    name: 'Van Vihar Pine Park & Beas Bank',
    destinationId: 'manali',
    lat: 32.239393,
    lng: 77.18921,
  },
  'extra-man-monastery': {
    placeId: 'extra-man-monastery',
    name: 'Himalayan Nyingmapa Buddhist Monastery',
    destinationId: 'manali',
    lat: 32.242556,
    lng: 77.188596,
  },
  'extra-man-sissu': {
    placeId: 'extra-man-sissu',
    name: 'Atal Tunnel & Sissu Waterfall View',
    destinationId: 'manali',
    lat: 32.466602,
    lng: 77.122289,
  },

  // Udaipur (8)
  'uda-pichola': {
    placeId: 'uda-pichola',
    name: 'Lake Pichola & Ambrai Ghat Sunset',
    destinationId: 'udaipur',
    lat: 24.577726,
    lng: 73.679932,
  },
  'uda-citypalace': {
    placeId: 'uda-citypalace',
    name: 'City Palace Courtyard & Museum',
    destinationId: 'udaipur',
    lat: 24.57606,
    lng: 73.683567,
  },
  'uda-karni': {
    placeId: 'uda-karni',
    name: 'Bahubali Hills & Badi Lake',
    destinationId: 'udaipur',
    lat: 24.620242,
    lng: 73.643507,
  },
  'uda-hathipole': {
    placeId: 'uda-hathipole',
    name: 'Hathipole Bazaar & Dal Baati Thali',
    destinationId: 'udaipur',
    lat: 24.586751,
    lng: 73.687588,
  },
  'uda-saheliyon': {
    placeId: 'uda-saheliyon',
    name: 'Saheliyon Ki Bari Fountain Garden',
    destinationId: 'udaipur',
    lat: 24.603066,
    lng: 73.685463,
  },
  'uda-fatehsagar': {
    placeId: 'uda-fatehsagar',
    name: 'Fateh Sagar Lake Cycling Promenade',
    destinationId: 'udaipur',
    lat: 24.602061,
    lng: 73.672064,
  },
  'extra-uda-jagdish': {
    placeId: 'extra-uda-jagdish',
    name: 'Jagdish Temple & Old City Lane Walk',
    destinationId: 'udaipur',
    lat: 24.580712,
    lng: 73.684643,
  },
  'extra-uda-doodh': {
    placeId: 'extra-uda-doodh',
    name: 'Doodh Talai Musical Park & Sunset Ridge',
    destinationId: 'udaipur',
    lat: 24.568061,
    lng: 73.685328,
  },
};

const ALL_CURATED_FOR_NAME_MATCH = [
  ...CURATED_PLACES,
  ...Object.values(DESTINATION_LOCAL_EXTRAS).flat(),
];

export function getPlaceCoordinates(placeId?: string): PlaceLocationRecord | null {
  if (!placeId) return null;
  return PLACE_COORDINATES[placeId] ?? null;
}

/**
 * Resolves coordinates strictly from verified local catalog entries.
 * Never fabricates coordinates for unmapped custom stops.
 */
export function getItineraryItemCoordinates(
  item: Pick<ItineraryItem, 'placeId' | 'destinationId' | 'name'>
): GeoCoordinates | null {
  if (item.placeId) {
    const direct = PLACE_COORDINATES[item.placeId];
    if (direct) {
      return { lat: direct.lat, lng: direct.lng };
    }
  }

  const normalizedName = item.name.trim().toLowerCase();
  if (!normalizedName) return null;

  const catalogMatch = ALL_CURATED_FOR_NAME_MATCH.find(
    (place) =>
      place.destinationId === item.destinationId &&
      place.name.trim().toLowerCase() === normalizedName
  );
  if (catalogMatch) {
    const matchedCoords = PLACE_COORDINATES[catalogMatch.id];
    if (matchedCoords) {
      return { lat: matchedCoords.lat, lng: matchedCoords.lng };
    }
  }

  return null;
}

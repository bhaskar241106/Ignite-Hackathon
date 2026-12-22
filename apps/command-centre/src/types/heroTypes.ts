export interface DistrictSummary {
  id: string;
  name: string;
  code?: string;
  activeIncidents?: number;
  officerCount?: number;
}

export interface Incident {
  id: string;
  title?: string;
  description?: string;
  category?: string;
  severity?: string;
  priority?: string;
  status?: 'Open' | 'Dispatched' | 'Resolved' | 'Closed' | string;
  assigneeId?: string | null;
  lat?: number;
  lng?: number;
  latitude?: number;
  longitude?: number;
  locationLat?: number;
  locationLng?: number;
  createdAt?: string;
  district?: string;
  districtId?: string;
  location?: string;
  timestamp?: string;
  officerName?: string;
  source?: string;
}

export interface User {
  id: string;
  name?: string;
  fullName?: string;
  email?: string;
  role?: string;
  district?: string;
  districtId?: string;
  status?: string;
  badgeNumber?: string;
}

export interface FlyTo3DTarget {
  id?: string;
  kind?: string;
  title?: string;
  name?: string;
  description?: string;
  lat: number;
  lng: number;
  label?: string;
  zoom?: number;
}

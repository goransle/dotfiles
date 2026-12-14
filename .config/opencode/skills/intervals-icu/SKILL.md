---
name: intervals-icu
description: Fetch athlete data from intervals.icu API - activities, wellness, events, and workouts
---

# Intervals.icu Data Fetcher

## Overview
This skill provides commands and workflows to fetch data from the intervals.icu training platform API.

## Authentication

### API Key (Personal Use)
Generate an API key from intervals.icu Settings → API Access.

**Authentication method**: Basic Auth
- Username: `API_KEY`
- Password: Your API key
- Header: `Authorization: Basic base64("API_KEY:YOUR_API_KEY")`

### Base URL
```
https://intervals.icu/api/v1
```

## Key Endpoints

| Data Type | Endpoint | Description |
|-----------|----------|-------------|
| Activities | `GET /api/v1/athlete/{id}/activities` | List activities with date filtering |
| Wellness | `GET /api/v1/athlete/{id}/wellness` | Sleep, HRV, stress, recovery data |
| Events | `GET /api/v1/athlete/{id}/events` | Calendar events |
| Workouts | `GET /api/v1/athlete/{id}/workouts` | Planned workouts |
| Activity Details | `GET /api/v1/activity/{activityId}` | Single activity with intervals |
| Activity Streams | `GET /api/v1/activity/{activityId}/streams` | Time series data (HR, power, cadence) |

## Date Filtering

All list endpoints support date range parameters:
- `oldest`: Start date (ISO format: YYYY-MM-DD)
- `newest`: End date (ISO format: YYYY-MM-DD)

## Deduplication

When syncing activities from multiple providers (e.g., Garmin Connect, Zwift, TrainerRoad), the same workout can appear multiple times in the activities list. The `id` field is consistent across providers and serves as a unique identifier.

### Why Duplicates Happen
- Same activity uploaded to multiple platforms
- Integrations syncing from different sources
- Manual uploads from multiple devices

### Deduplication Approach
Use the `id` field to identify and remove duplicates. The `id` is consistent regardless of which provider submitted the activity.

### The `source` Field
Each activity includes a `source` field that indicates which platform submitted the activity. Common values include:
- `Garmin` - Garmin Connect
- `Zwift` - Zwift
- `TrainerRoad` - TrainerRoad
- `Strava` - Strava
- `Manual` - Manually entered
- Other platforms may appear depending on your integrations

### Python Example (with Deduplication)
```python
import base64
import requests
from datetime import date, timedelta
from collections import defaultdict

API_KEY = "your-api-key"
ATHLETE_ID = "i12345"
BASE_URL = "https://intervals.icu/api/v1"

# Calculate date range (last 7 days)
end_date = date.today()
start_date = end_date - timedelta(days=7)

# Prepare auth
auth = base64.b64encode(f"API_KEY:{API_KEY}".encode()).decode()

headers = {
    "Authorization": f"Basic {auth}",
    "Content-Type": "application/json"
}

# Fetch activities
activities_url = f"{BASE_URL}/athlete/{ATHLETE_ID}/activities"
params = {"oldest": start_date.isoformat(), "newest": end_date.isoformat()}
activities = requests.get(activities_url, headers=headers, params=params).json()

# Deduplicate by id (prefer Garmin source, keep first occurrence otherwise)
def prefer_garmin_deduplicate(activities):
    """Deduplicate activities, preferring Garmin source when duplicates exist."""
    # Group activities by id
    by_id = defaultdict(list)
    for activity in activities:
        by_id[activity.get("id")].append(activity)
    
    # For each id, pick Garmin if available, otherwise first occurrence
    unique_activities = []
    for act_id, acts in by_id.items():
        # Find Garmin source
        garmin_activity = next((a for a in acts if a.get("source") == "Garmin"), None)
        if garmin_activity:
            unique_activities.append(garmin_activity)
        else:
            # No Garmin, keep first occurrence
            unique_activities.append(acts[0])
    
    return unique_activities

unique_activities = prefer_garmin_deduplicate(activities)

print(f"Total activities: {len(activities)}")
print(f"Unique activities: {len(unique_activities)}")
print(f"Duplicates removed: {len(activities) - len(unique_activities)}")
```

### JavaScript/Node.js Example (with Deduplication)
```javascript
import { IntervalsClient } from 'intervals-icu';

const client = new IntervalsClient({ 
  apiKey: 'YOUR_API_KEY', 
  athleteId: 'i12345' 
});

// Fetch last 7 days of activities
const sevenDaysAgo = new Date();
sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

const activities = await client.activities.getActivities({
  oldest: sevenDaysAgo.toISOString().split('T')[0],
  newest: new Date().toISOString().split('T')[0]
});

// Deduplicate by id, preferring Garmin source
function preferGarminDeduplicate(activities) {
  const byId = new Map();
  
  for (const activity of activities) {
    const existing = byId.get(activity.id);
    
    if (!existing) {
      // First occurrence of this id
      byId.set(activity.id, activity);
    } else if (activity.source === "Garmin" && existing.source !== "Garmin") {
      // Prefer Garmin over non-Garmin
      byId.set(activity.id, activity);
    }
    // Otherwise keep existing (first occurrence or better source)
  }
  
  return Array.from(byId.values());
}

const unique = preferGarminDeduplicate(activities);

console.log(`Total activities: ${activities.length}`);
console.log(`Unique activities: ${unique.length}`);
```

## Preferring Garmin Activities

When duplicates exist across multiple activity sources (e.g., the same ride uploaded to both Zwift and Garmin Connect), you may want to prefer data from a specific source. Garmin is typically preferred because it includes the most complete data including GPS, heart rate, power, and sensor data.

### Why Prefer Garmin?
- Garmin Connect typically has the most complete metadata
- GPS and sensor data is usually more reliable
- Better integration with other Garmin ecosystem data
- More accurate distance and elevation data

### Preference Logic
The deduplication logic follows this priority:
1. If any duplicate has `source` = "Garmin", use that one
2. Otherwise, keep the first occurrence in the list

### Customizing the Source Preference
To prefer a different source (e.g., Zwift), modify the source check in the deduplication function:

```python
# For Zwift preference instead:
zwift_activity = next((a for a in acts if a.get("source") == "Zwift"), None)
```

```javascript
// For Zwift preference instead:
} else if (activity.source === "Zwift" && existing.source !== "Zwift") {
```

## Fetch Last 7 Days Data

### Get Your Athlete ID
```bash
curl -u API_KEY:YOUR_API_KEY "https://intervals.icu/api/v1/athlete"
```

### Fetch Activities (Last 7 Days)
```bash
# Calculate dates
END_DATE=$(date +%Y-%m-%d)
START_DATE=$(date -v-7d +%Y-%m-%d)

curl -u API_KEY:YOUR_API_KEY \
  "https://intervals.icu/api/v1/athlete/i12345/activities?oldest=${START_DATE}&newest=${END_DATE}"
```

### Fetch Wellness Data (Last 7 Days)
```bash
curl -u API_KEY:YOUR_API_KEY \
  "https://intervals.icu/api/v1/athlete/i12345/wellness?oldest=${START_DATE}&newest=${END_DATE}"
```

### Fetch Events (Last 7 Days)
```bash
curl -u API_KEY:YOUR_API_KEY \
  "https://intervals.icu/api/v1/athlete/i12345/events?oldest=${START_DATE}&newest=${END_DATE}"
```

## Python Example

```python
import base64
import requests
from datetime import date, timedelta
from collections import defaultdict

API_KEY = "your-api-key"
ATHLETE_ID = "i12345"
BASE_URL = "https://intervals.icu/api/v1"

# Calculate date range (last 7 days)
end_date = date.today()
start_date = end_date - timedelta(days=7)

# Prepare auth
auth = base64.b64encode(f"API_KEY:{API_KEY}".encode()).decode()

headers = {
    "Authorization": f"Basic {auth}",
    "Content-Type": "application/json"
}

# Fetch activities
activities_url = f"{BASE_URL}/athlete/{ATHLETE_ID}/activities"
params = {"oldest": start_date.isoformat(), "newest": end_date.isoformat()}
activities = requests.get(activities_url, headers=headers, params=params).json()

# Deduplicate by id (prefer Garmin source, keep first occurrence otherwise)
def prefer_garmin_deduplicate(activities):
    """Deduplicate activities, preferring Garmin source when duplicates exist."""
    by_id = defaultdict(list)
    for activity in activities:
        by_id[activity.get("id")].append(activity)
    
    unique_activities = []
    for act_id, acts in by_id.items():
        garmin_activity = next((a for a in acts if a.get("source") == "Garmin"), None)
        if garmin_activity:
            unique_activities.append(garmin_activity)
        else:
            unique_activities.append(acts[0])
    
    return unique_activities

unique_activities = prefer_garmin_deduplicate(activities)

# Fetch wellness
wellness_url = f"{BASE_URL}/athlete/{ATHLETE_ID}/wellness"
wellness = requests.get(wellness_url, headers=headers, params=params).json()

print(f"Activities: {len(activities)}")
print(f"Unique activities: {len(unique_activities)}")
print(f"Wellness entries: {len(wellness)}")
```

## Node.js Example

```javascript
import { IntervalsClient } from 'intervals-icu';

const client = new IntervalsClient({ 
  apiKey: 'YOUR_API_KEY', 
  athleteId: 'i12345' 
});

// Fetch last 7 days of activities
const sevenDaysAgo = new Date();
sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

const activities = await client.activities.getActivities({
  oldest: sevenDaysAgo.toISOString().split('T')[0],
  newest: new Date().toISOString().split('T')[0]
});

// Deduplicate by id, preferring Garmin source
function preferGarminDeduplicate(activities) {
  const byId = new Map();
  
  for (const activity of activities) {
    const existing = byId.get(activity.id);
    
    if (!existing) {
      byId.set(activity.id, activity);
    } else if (activity.source === "Garmin" && existing.source !== "Garmin") {
      byId.set(activity.id, activity);
    }
  }
  
  return Array.from(byId.values());
}

const unique = preferGarminDeduplicate(activities);

console.log(`Total activities: ${activities.length}`);
console.log(`Unique activities: ${unique.length}`);
```

## Required Environment Variables

Set these before using the API:

| Variable | Description |
|----------|-------------|
| `INTERVALS_ICU_API_KEY` | Your API key from intervals.icu settings |
| `INTERVALS_ATHLETE_ID` | Your athlete ID (or "0" for authenticated user) |

## Commands Available

When this skill is loaded, you can ask me to:
1. **Fetch activities** from the last 7 days
2. **Fetch wellness data** (sleep, HRV, stress, recovery)
3. **Fetch calendar events** from the last 7 days
4. **Fetch workouts** from the last 7 days
5. **Get activity details** for a specific activity
6. **Export data** to JSON or CSV format
7. **Deduplicate activities** by removing duplicates using the `id` field, preferring Garmin source when duplicates exist

Just tell me what data you want and I'll fetch it using the API!

## Notes

- The API returns JSON by default
- Append `.csv` to activities endpoint for CSV: `/athlete/{id}/activities.csv`
- Activity streams require the activity ID (not athlete ID)
- Wellness data includes: resting HR, HRV, sleep quality, stress, recovery score, fatigue, motivation, mood

(End of file - total lines above)

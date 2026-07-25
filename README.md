# weather-tracker

A small, dependency-free web app that shows the **current weather in up to three regions** side by side.

## Features

- Search any city or region with type-ahead suggestions.
- Track up to **three** regions at once; each shown as a live weather card.
- Current temperature, "feels like", humidity, wind speed, conditions, and last-updated time.
- Your regions are saved in the browser (`localStorage`), so they persist across visits.
- "Refresh all" to pull the latest readings.
- No build step, no API key, no dependencies.

## Running it

It's a static site — just open `index.html` in a browser:

```bash
# from the project directory
python3 -m http.server 8000
# then visit http://localhost:8000
```

(You can also open `index.html` directly, but serving over HTTP avoids browser
restrictions on some setups.)

## How it works

- **Geocoding** (turning a place name into coordinates) uses the free
  [Open-Meteo Geocoding API](https://open-meteo.com/en/docs/geocoding-api).
- **Current conditions** use the free
  [Open-Meteo Forecast API](https://open-meteo.com/en/docs).

Neither requires an API key. Weather codes are mapped to human-readable
descriptions and icons using the WMO weather interpretation codes.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Markup and card template |
| `styles.css` | Styling (dark theme, responsive card grid) |
| `app.js` | Search, geocoding, weather fetching, rendering, persistence |

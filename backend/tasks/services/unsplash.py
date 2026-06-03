import requests
from django.conf import settings

UNSPLASH_API = 'https://api.unsplash.com'
SEARCH_TIMEOUT = 8
DOWNLOAD_TIMEOUT = 8


class UnsplashError(Exception):
    """Raised when the upstream Unsplash request fails. Carries an HTTP status."""

    def __init__(self, detail, status_code):
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _headers():
    key = getattr(settings, 'UNSPLASH_ACCESS_KEY', '')
    if not key:
        raise UnsplashError('Unsplash is not configured on the server.', 503)
    return {'Authorization': f'Client-ID {key}'}


def _shape_photo(photo):
    urls = photo.get('urls') or {}
    user = photo.get('user') or {}
    user_links = user.get('links') or {}
    links = photo.get('links') or {}
    return {
        'id': photo.get('id'),
        'description': photo.get('description') or photo.get('alt_description') or '',
        'urls': {
            'thumb': urls.get('thumb'),
            'small': urls.get('small'),
            'regular': urls.get('regular'),
        },
        'user': {
            'name': user.get('name'),
            'link': user_links.get('html'),
        },
        'download_location': links.get('download_location'),
    }


def search_photos(query, page=1, per_page=12):
    try:
        resp = requests.get(
            f'{UNSPLASH_API}/search/photos',
            headers=_headers(),
            params={'query': query, 'page': page, 'per_page': per_page},
            timeout=SEARCH_TIMEOUT,
        )
    except requests.Timeout:
        raise UnsplashError('Unsplash request timed out.', 504)
    except requests.RequestException:
        raise UnsplashError('Could not reach Unsplash.', 502)

    if resp.status_code == 403:
        raise UnsplashError('Unsplash rate limit exceeded. Try again later.', 429)
    if resp.status_code == 401:
        raise UnsplashError('Unsplash authentication failed.', 502)
    if resp.status_code >= 400:
        raise UnsplashError('Unsplash returned an error.', 502)

    data = resp.json()
    return {
        'total': data.get('total', 0),
        'total_pages': data.get('total_pages', 0),
        'results': [_shape_photo(p) for p in data.get('results', [])],
    }


def track_download(download_location):
    # SSRF guard: only allow hitting Unsplash's own download endpoints.
    if not isinstance(download_location, str) or not download_location.startswith(f'{UNSPLASH_API}/'):
        raise UnsplashError('Invalid download_location.', 400)
    try:
        requests.get(download_location, headers=_headers(), timeout=DOWNLOAD_TIMEOUT)
    except requests.RequestException:
        # Best-effort per Unsplash guidelines; never block the user action on this.
        pass

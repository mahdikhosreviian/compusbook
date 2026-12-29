# Local-evaluation image only.
#
# This image intentionally runs Django's development server. It is NOT a
# production image: no production WSGI/ASGI server, TLS, static server or
# process supervisor is included. See docs/deployment-runbook.md.

FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

COPY requirements ./requirements
RUN python -m pip install --upgrade pip \
    && python -m pip install -r requirements/base.txt

COPY . .

RUN useradd --create-home --uid 10001 campusbook \
    && mkdir -p media private-media staticfiles \
    && chown -R campusbook:campusbook /app

USER campusbook

EXPOSE 8000

# Local evaluation only. Do not use runserver in production.
CMD ["python", "manage.py", "runserver", "0.0.0.0:8000", "--noreload"]

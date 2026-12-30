# Start with a lightweight Linux image that already has Python 3.14.
FROM python:3.14-slim

# Create /app and use it as the working directory for the instructions below.
WORKDIR /app

# Copy the dependency list first so Docker can reuse the install layer
# when only your Django source code changes.
COPY requirements.txt .

# Install the Python dependencies without keeping pip's download cache.
RUN python -m pip install --no-cache-dir -r requirements.txt

# Copy the backend source into /app, excluding files listed in .dockerignore.
COPY . .

# Supply temporary placeholders so Django can load settings during this step.
# Collect the static files into the image without prompting for input.
RUN ROWZERO_SECRET_KEY=collectstatic-only ROWZERO_DB_PASSWORD=collectstatic-only \
    python manage.py collectstatic --noinput

# Document that the container listens on port 8000.
# This alone does not publish the port to your machine.
EXPOSE 8000

# When the container starts, run Django's WSGI app with Gunicorn.
# Listen on all container interfaces and send access logs to stdout.
CMD ["gunicorn", "--bind", "0.0.0.0:8000", "--access-logfile", "-", "config.wsgi:application"]
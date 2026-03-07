# OHIF Viewer - Local Development Guide

# How to run locally

1. Orthanc + scorer + orthanc-proxy
```
docker-compose up --force-recreate --build
```

2. Run Ohif local dev
```
APP_CONFIG=config/sinapsos_local.js yarn dev
```


3. Dicom image setup (one off)
```
docker compose up orthanc orthanc-proxy scorer --force-recreate --build
```




This guide provides step-by-step instructions for running the OHIF Medical Imaging Viewer locally for development purposes.

## Prerequisites

Before you begin, ensure you have the following installed:

- [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/)
- [Node.js 18+](https://nodejs.org/)
- [Yarn 1.20.0+](https://yarnpkg.com/getting-started/install)

**Note:** This project uses Yarn Workspaces to manage multiple packages in a monorepo structure. Yarn workspaces are enabled by default in Yarn 1.20.0+ (no additional configuration needed).

## Initial Setup

### Install Dependencies

From the project root directory:

```bash
yarn install
```

This will install all required dependencies for the project.

**Note:** The Docker network (`ohif`) will be created automatically when you start the services, so no manual network creation is needed.

## Docker Compose Files

This project uses multiple Docker Compose files for different services:

- **`compose.yml`**: Backend services (Orthanc, Orthanc Proxy, Scorer)
- **`compose.ohif.yml`**: OHIF Viewer container (production mode)
- **`compose.dicom-setup.yml`**: One-time DICOM processing and upload

## Running the Application Locally

### Step 1: Start Backend Services

Start Orthanc (DICOM server), Orthanc Proxy, and Scorer services:

```bash
docker compose up orthanc orthanc-proxy scorer --force-recreate --build
```

**What this does:**
- **Orthanc** (port 8042): DICOM server for storing and retrieving medical images
- **Orthanc Proxy** (port 8043): Authenticated proxy for Orthanc with CORS support
- **Scorer** (port 5000): Flask service for segmentation scoring and evaluation

Wait until all services are running. You can verify by checking:
- Orthanc UI: http://localhost:8042
- Orthanc Proxy: http://localhost:8043
- Scorer API: http://localhost:5000/health

### Step 2: Process and Upload DICOM Images (One-time Setup)

This step converts RTSTRUCT files to SEG format and uploads all DICOM files to Orthanc. **This only needs to be done once or when adding new DICOM files.**

1. Create a `dicom` directory in the project root
2. Place your DICOM files in the `dicom` directory
3. Run the following command:

```bash
docker compose -f compose.dicom-setup.yml up --force-recreate --build
```

**What this does:**
1. Converts RTSTRUCT (Radiotherapy Structure) files to SEG (Segmentation) format
2. Uploads converted SEG files to Orthanc
3. Uploads original DICOM files to Orthanc
4. Stores reference segmentations for scoring

The process will automatically exit when complete. Check the logs to verify successful upload.

### Step 3: Start the OHIF Viewer (Development Mode)

Start the OHIF Viewer in development mode with the local configuration:

```bash
APP_CONFIG=config/sinapsos_local.js yarn dev
```

**What this does:**
- Starts the OHIF Viewer development server
- Uses the local configuration (`sinapsos_local.js`) which points to:
  - Orthanc Proxy at `http://localhost:8043`
  - Scorer service at `http://localhost:5000`
- Enables hot-reloading for development

The application will be available at: **http://localhost:3000**

## Running OHIF in Production Mode (Docker)

If you prefer to run the OHIF Viewer in production mode using Docker instead of development mode:

```bash
docker compose -f compose.ohif.yml up --force-recreate --build
```

**What this does:**
- Builds and starts the OHIF Viewer container
- Serves the production-optimized build via Nginx
- Available at http://localhost:3000

**Note:** You must still run the backend services (Step 1) before starting the OHIF container.

## Configuration Files

The project uses different configuration files for different environments:

| Config File | Orthanc | Scorer | Use Case |
|-------------|---------|--------|----------|
| `config/sinapsos_local.js` | `http://localhost:8043` | `http://localhost:5000` | Local development |
| `config/sinapsos.js` | `https://orthanc.eno1.net` | `https://scorer.eno1.net` | Production |

## Port Reference

| Service | Port | URL |
|---------|------|-----|
| OHIF Viewer | 3000 | http://localhost:3000 |
| Orthanc (Direct) | 8042 | http://localhost:8042 |
| Orthanc (Proxy) | 8043 | http://localhost:8043 |
| Scorer API | 5000 | http://localhost:5000 |
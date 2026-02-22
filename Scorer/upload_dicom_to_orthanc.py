#!/usr/bin/env python3
"""
Upload DICOM files to Orthanc server

This script uploads all files from a specified directory (and subdirectories)
to an Orthanc DICOM server using parallel uploads for improved performance.

Usage:
    python upload_dicom_to_orthanc.py <input_directory> [OPTIONS]

Examples:
    # Upload files from the dicom directory
    python upload_dicom_to_orthanc.py ./dicom

    # Upload files from seg_output directory
    python upload_dicom_to_orthanc.py ./Scorer/seg_output

    # Upload with custom Orthanc URL
    python upload_dicom_to_orthanc.py ./dicom --orthanc-url http://localhost:8042

    # Upload with custom number of parallel workers
    python upload_dicom_to_orthanc.py ./dicom --max-workers 10

Arguments:
    input_directory    Directory containing DICOM files to upload (required)

Options:
    --orthanc-url     Orthanc server URL (default: http://orthanc:8042)
    --max-workers     Number of parallel uploads (default: 5)
    --help           Show this help message
"""

import os
import requests
import argparse
import concurrent.futures
import threading
import time

# Configuration
ORTHANC_URL = "http://orthanc:8042"
MAX_WORKERS = 5  # Number of parallel uploads

# Global variables for progress tracking
success_count = 0
error_count = 0
processed_count = 0
total_files = 0
print_lock = threading.Lock()

def upload_single_file(session, file_path, orthanc_url):
    global success_count, error_count, processed_count

    filename = os.path.basename(file_path)
    status = "UNKNOWN"

    try:
        with open(file_path, "rb") as f:
            dicom_data = f.read()

        # Orthanc expects raw binary data
        response = session.post(
            f"{orthanc_url}/instances",
            data=dicom_data,
            headers={'Content-Type': 'application/dicom'}
        )

        if response.status_code == 200:
            status = "SUCCESS"
            with print_lock:
                success_count += 1
        elif response.status_code == 409:
            status = "SKIP (Already exists)"
            with print_lock:
                success_count += 1  # Count as success since file is already there
        elif response.status_code == 400:
            # Common for non-DICOM files
            try:
                error_msg = response.json().get('Message', 'Bad request')[:50]
                status = f"SKIP (HTTP 400: {error_msg})"
            except:
                status = "SKIP (HTTP 400: Not DICOM or invalid format)"
            with print_lock:
                error_count += 1
        elif response.status_code == 413:
            status = "FAIL (HTTP 413: File too large)"
            with print_lock:
                error_count += 1
        elif response.status_code == 500:
            try:
                error_msg = response.json().get('Message', 'Server error')[:50]
                status = f"FAIL (HTTP 500: {error_msg})"
            except:
                status = "FAIL (HTTP 500: Internal server error)"
            with print_lock:
                error_count += 1
        elif response.status_code == 503:
            status = "FAIL (HTTP 503: Service unavailable)"
            with print_lock:
                error_count += 1
        else:
            # Try to get error message from response
            try:
                error_msg = response.json().get('Message', response.reason or 'Unknown error')[:50]
                status = f"FAIL (HTTP {response.status_code}: {error_msg})"
            except:
                status = f"FAIL (HTTP {response.status_code}: {response.reason or 'Unknown error'})"
            with print_lock:
                error_count += 1

    except FileNotFoundError:
        status = "ERROR (File not found)"
        with print_lock:
            error_count += 1
    except requests.exceptions.RequestException as e:
        status = f"ERROR (Network: {str(e)[:50]})"
        with print_lock:
            error_count += 1
    except Exception as e:
        status = f"ERROR ({str(e)[:50]})"
        with print_lock:
            error_count += 1

    with print_lock:
        processed_count += 1
        # Log individual file upload status
        print(f"[{processed_count}/{total_files}] {filename}: {status}")

def upload_to_orthanc_parallel(folder_path, orthanc_url, max_workers):
    global total_files

    if not os.path.exists(folder_path):
        print(f"Error: Directory '{folder_path}' does not exist.")
        return

    if not os.path.isdir(folder_path):
        print(f"Error: '{folder_path}' is not a directory.")
        return

    print(f"Uploading DICOM files from: {folder_path}")

    # Collect files
    print("Scanning folder...", end=" ")
    files_to_upload = []
    for root_dir, _, files in os.walk(folder_path):
        for file in files:
            files_to_upload.append(os.path.join(root_dir, file))

    total_files = len(files_to_upload)
    print(f"Found {total_files} files.")

    if total_files == 0:
        print("No files found to upload.")
        return

    print(f"Starting parallel upload (Threads: {max_workers})...")
    print("-" * 60)

    start_time = time.time()

    # Use a Session for connection pooling (faster)
    with requests.Session() as session:
        # We can pass the session to threads, requests.Session is thread-safe
        with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as executor:
            # Create a tuple for each file to pass arguments to the function
            futures = [executor.submit(upload_single_file, session, f, orthanc_url) for f in files_to_upload]

            # Wait for all to complete
            concurrent.futures.wait(futures)

    duration = time.time() - start_time

    print("\n" + "-" * 60)
    print(f"Done in {duration:.2f} seconds.")
    print(f"Successful: {success_count}")
    print(f"Failed/Skipped: {error_count}")

def main():
    parser = argparse.ArgumentParser(description="Upload DICOM files to Orthanc server")
    parser.add_argument("input_dir", help="Directory containing DICOM files to upload")
    parser.add_argument("--orthanc-url", default=ORTHANC_URL, help=f"Orthanc server URL (default: {ORTHANC_URL})")
    parser.add_argument("--max-workers", type=int, default=MAX_WORKERS, help=f"Number of parallel uploads (default: {MAX_WORKERS})")

    args = parser.parse_args()

    upload_to_orthanc_parallel(args.input_dir, args.orthanc_url, args.max_workers)

if __name__ == "__main__":
    main()
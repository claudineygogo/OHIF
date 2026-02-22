# RTSTRUCT to SEG and JSON Converter

This folder contains tools for converting DICOM RTSTRUCT files to SEG format and JSON reference files.

## Main Script: `rtstruct_to_seg_json.py`

This script converts RTSTRUCT (Radiotherapy Structure Set) files to DICOM SEG (Segmentation) format and generates corresponding JSON reference files for use with OHIF viewer.

### Prerequisites

Install the required Python dependencies:

```bash
pip install -r requirements.txt
```

Required packages include:
- `pydicom`
- `SimpleITK`
- `numpy`
- `scikit-image`
- `highdicom`

### Usage

#### Basic Usage

Convert all ROIs in an RTSTRUCT file (SEG files will be saved to `./seg_output`):

```bash
python rtstruct_to_seg_json.py /path/to/dicom/directory
```

#### Advanced Usage

**Specify custom output directories for both SEG and JSON files:**
```bash
python rtstruct_to_seg_json.py /path/to/dicom/directory --seg_output_dir /custom/seg/path --references_dir /custom/json/path
```

**Specify output directory for JSON files only:**
```bash
python rtstruct_to_seg_json.py /path/to/dicom/directory --references_dir /custom/output/path
```

**Process specific ROIs only:**
```bash
python rtstruct_to_seg_json.py /path/to/dicom/directory --rois "Brain" "Brainstem" "Area_Postrema"
```

**Example with relative paths:**
```bash
python rtstruct_to_seg_json.py ./dicom --seg_output_dir ./my_segs --references_dir References --rois "Brain" "Eye_L" "Eye_R"
```

### Arguments

- `input_dir` (required): Directory containing DICOM images and RTSTRUCT files
- `--seg_output_dir` (optional): Output directory for SEG files (default: "./seg_output")
- `--references_dir` (optional): Output directory for JSON files (default: "References" relative to script location)
- `--rois` (optional): Space-separated list of ROI names to process. If not specified, all ROIs are processed.

### Input Requirements

The input directory must contain:
1. **CT DICOM files**: Used as reference geometry for the conversion
2. **RTSTRUCT file(s)**: Contains the structure contours to be converted

### Output Files

The script generates two types of output:

1. **SEG files**: Saved in the SEG output directory (default: `./seg_output`)
   - Format: `{ROI_Name}.dcm`
   - These are DICOM Segmentation objects that can be loaded in DICOM viewers

2. **JSON reference files**: Saved in the references directory
   - Path structure: `{references_dir}/{PatientID}/{StructureName}.json`
   - Contains voxel indices for use with OHIF viewer
   - Format:
     ```json
     {
       "non_zero_indices": [list of global voxel indices],
       "origin_slice_index": 0
     }
     ```

### Example Output Structure

```
/home/user/Projects/OHIF/Scorer/References/
└── Head and Neck Case/
    ├── Area_Postrema.json
    ├── Brain.json
    ├── Brainstem.json
    ├── Bone_Mandible.json
    └── ...

./seg_output/
├── Area_Postrema.dcm     # Generated SEG file
├── Brain.dcm             # Generated SEG file
├── Brainstem.dcm         # Generated SEG file
└── ...

/path/to/input/dicom/
├── IMG-0001.dcm          # Original CT images
├── IMG-0002.dcm
├── RTSTRUCT.dcm          # Original RTSTRUCT file
└── ...
```

### Logging

The script provides detailed logging information including:
- Number of RTSTRUCT files found
- Processing progress for each ROI
- Generated file paths
- Error messages for any issues

### Error Handling

Common issues and solutions:

1. **No RTSTRUCT files found**: Ensure the input directory contains valid RTSTRUCT DICOM files
2. **Referenced series not found**: The RTSTRUCT must reference CT images that are present in the same directory
3. **Empty ROI**: Some ROIs may not contain valid contour data and will be skipped
4. **Dimension mismatch**: SEG files must match the dimensions of the reference CT images

### Technical Details

- The script uses SimpleITK for DICOM series reading and coordinate transformations
- Contours are rasterized using scikit-image polygon functions
- SEG files are created using the highdicom library following DICOM standards
- JSON files contain global voxel indices for efficient storage and retrieval

### Related Files

- `requirements.txt`: Python package dependencies
- `scorer.py`: Main OHIF scoring application
- `app.py`: Web application interface

## Upload Scripts

This directory also contains Python scripts for uploading DICOM files to Orthanc server.

### `upload_seg_to_orthanc.py`

Specialized script for uploading SEG files to Orthanc server with optimizations for segmentation data.

**Features:**
- **SEG Format Detection**: Automatically identifies and uploads only SEG DICOM files
- **Optimized for Large Files**: Increased timeouts and reduced default thread count for SEG files
- **Progress Tracking**: Real-time progress display with detailed status for each file
- **Error Handling**: Comprehensive error reporting with specific HTTP status codes

**Basic Usage:**
```bash
# Upload SEG files from default output directory
python3 upload_seg_to_orthanc.py ./seg_output

# Upload with custom Orthanc server
python3 upload_seg_to_orthanc.py ./seg_output --orthanc-url http://localhost:8042

# Upload with more parallel workers
python3 upload_seg_to_orthanc.py ./seg_output --max-workers 5

# Upload all DICOM files (not just SEG)
python3 upload_seg_to_orthanc.py ./seg_output --no-filter-seg
```

### `upload_dicom_to_orthanc.py`

General-purpose DICOM uploader for all DICOM file types.

**Basic Usage:**
```bash
# Upload all DICOM files from a directory
python3 upload_dicom_to_orthanc.py ./dicom

# Upload with custom settings
python3 upload_dicom_to_orthanc.py ./dicom --orthanc-url http://localhost:8042 --max-workers 10
```

## Complete Workflow

Here's the typical workflow for converting and uploading SEG files:

```bash
# Step 1: Convert RTSTRUCT to SEG files
python3 rtstruct_to_seg_json.py /path/to/dicom/folder --seg_output_dir ./seg_output

# Step 2: Upload generated SEG files to Orthanc
python3 upload_seg_to_orthanc.py ./seg_output

# Step 3: Access Orthanc web interface to view uploaded files
# Navigate to: http://orthanc:8042 (or your configured URL)
```

### Upload Script Requirements

- Python 3.6+
- Required packages:
  - `requests`
  - `pydicom` (for SEG file detection)
  - Standard library modules: `os`, `argparse`, `concurrent.futures`, `threading`, `time`

### Configuration

Both upload scripts use the same default configuration:
- **Default Orthanc URL**: `http://orthanc:8042`
- **SEG Upload Workers**: 3 (optimized for larger files)
- **General Upload Workers**: 5
- **Base URL Format**: Scripts expect base URL (host:port), `/instances` endpoint is hardcoded
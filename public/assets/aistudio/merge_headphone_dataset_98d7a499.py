"""
Non-Destructive Dataset Merger:
Merges the newly downloaded Roboflow Headphone dataset (date105/headphone-ofys4)
into a versioned copy 'exam_objects_dataset_v2' as Class 8: 'headphone'.
Preserves all original annotations and weights.
"""

import os
import shutil
import zipfile
from pathlib import Path
import yaml
from typing import Optional

BASE_DATASET = Path("exam_objects_dataset")
TARGET_DATASET = Path("exam_objects_dataset_v2")

# Class taxonomy for the 9-class model
UNIFIED_CLASSES = {
    0: "earphone",
    1: "hand_gestures",
    2: "head_rotation",
    3: "mobile_phone",
    4: "normal",
    5: "paper_passing",
    6: "peeking",
    7: "smartwatch",
    8: "headphone",  # New over-ear/on-ear headphone class
}


def find_headphone_source() -> Optional[Path]:
    """Finds downloaded headphone zip file or extracted directory."""
    # 1. Check for extracted folders matching the name
    for d in Path(".").glob("*headphone*"):
        if d.is_dir() and d.name != "exam_objects_dataset_v2":
            return d

    # 2. Check for zip files matching the name
    for z in Path(".").glob("*headphone*.zip"):
        extract_dir = Path("headphone_temp_extract")
        extract_dir.mkdir(exist_ok=True)
        print(f"[EXTRACT] Extracting '{z.name}' to '{extract_dir}'...")
        with zipfile.ZipFile(z, "r") as z_ref:
            z_ref.extractall(extract_dir)
        return extract_dir

    return None


def merge_datasets():
    if not BASE_DATASET.exists():
        print(f"[ERROR] Base dataset '{BASE_DATASET}' does not exist.")
        return

    headphone_src = find_headphone_source()
    if not headphone_src:
        print("[ERROR] Could not find the downloaded headphone dataset folder or zip.")
        print("Please place the downloaded 'headphone-ofys4' folder or zip in C:\\Users\\hp\\OneDrive\\Desktop\\cv_project\\")
        return

    print(f"[INFO] Using headphone source: {headphone_src.resolve()}")

    # 1. Create a clean versioned copy of the base dataset
    if TARGET_DATASET.exists():
        shutil.rmtree(TARGET_DATASET)
    print(f"[INFO] Cloning base dataset to '{TARGET_DATASET}'...")
    shutil.copytree(BASE_DATASET, TARGET_DATASET)

    added_counts = {"train": 0, "valid": 0, "test": 0}

    # 2. Merge headphone images and remapped labels
    for split in ["train", "valid", "test"]:
        src_split = headphone_src / split
        if not src_split.exists() and split == "valid":
            src_split = headphone_src / "val"

        if not src_split.exists():
            continue

        src_imgs = list((src_split / "images").glob("*.*"))
        src_lbls = src_split / "labels"

        dest_imgs = TARGET_DATASET / split / "images"
        dest_lbls = TARGET_DATASET / split / "labels"

        for img in src_imgs:
            lbl_file = src_lbls / (img.stem + ".txt")
            if not lbl_file.exists():
                continue

            # Prefix filenames to prevent name collisions
            new_img_name = f"hp_{img.name}"
            new_lbl_name = f"hp_{img.stem}.txt"

            shutil.copy2(img, dest_imgs / new_img_name)

            # Remap any object inside this dataset to Class 8 (headphone)
            remapped_lines = []
            for line in lbl_file.read_text(encoding="utf-8").splitlines():
                parts = line.strip().split()
                if len(parts) >= 5:
                    remapped_lines.append(f"8 {' '.join(parts[1:5])}")

            (dest_lbls / new_lbl_name).write_text("\n".join(remapped_lines) + "\n", encoding="utf-8")
            added_counts[split] += 1

    # 3. Write unified data.yaml
    yaml_path = TARGET_DATASET / "data.yaml"
    cfg = {
        "path": str(TARGET_DATASET.resolve()),
        "train": "train/images",
        "val": "valid/images",
        "test": "test/images",
        "nc": len(UNIFIED_CLASSES),
        "names": UNIFIED_CLASSES,
    }
    with open(yaml_path, "w", encoding="utf-8") as f:
        yaml.safe_dump(cfg, f, sort_keys=False)

    print("\n" + "=" * 70)
    print("DATASET MERGER COMPLETE: exam_objects_dataset_v2")
    print("=" * 70)
    for sp, cnt in added_counts.items():
        print(f"  - Added to [{sp}]: {cnt} headphone instances")
    print(f"  - Unified Classes: {UNIFIED_CLASSES}")
    print(f"  - Config generated: {yaml_path.resolve()}")
    print("=" * 70)


if __name__ == "__main__":
    merge_datasets()
"""
สคริปต์สร้างโครงสร้างไฟล์ทั้งหมดของโปรเจกต์ SAMS (School Activity Management System)
ตามที่ตัดทอนไว้ในเอกสาร spec (17 ไฟล์ + โฟลเดอร์ assets/images)

วิธีใช้:
    python create_sams_files.py
    (จะสร้างโฟลเดอร์ "sams-project" ในตำแหน่งเดียวกับที่รันสคริปต์นี้)
"""

import os

# ชื่อโฟลเดอร์โปรเจกต์หลัก — แก้ได้ตามต้องการ
PROJECT_ROOT = "sams-project"

# รายชื่อไฟล์ทั้งหมด (path แบบ relative จาก PROJECT_ROOT)
FILES = [
    # หน้า HTML หลัก
    "index.html",
    "dashboard.html",
    "admin.html",
    "teacher.html",
    "student.html",
    "reports.html",

    # CSS
    "css/main.css",
    "css/layout.css",
    "css/components.css",
    "css/pages.css",

    # JS
    "js/supabase-client.js",
    "js/auth.js",
    "js/admin.js",
    "js/teacher.js",
    "js/student.js",
    "js/reports.js",
    "js/shared.js",
]

# โฟลเดอร์ที่ต้องมีไว้ (แม้จะยังไม่มีไฟล์ข้างใน)
EMPTY_DIRS = [
    "assets/images",
]


def create_project_structure():
    created_files = []
    created_dirs = []

    # สร้างไฟล์ (พร้อมสร้างโฟลเดอร์แม่ให้อัตโนมัติถ้ายังไม่มี)
    for rel_path in FILES:
        full_path = os.path.join(PROJECT_ROOT, rel_path)
        os.makedirs(os.path.dirname(full_path), exist_ok=True)
        if not os.path.exists(full_path):
            with open(full_path, "w", encoding="utf-8") as f:
                pass  # ไฟล์เปล่า ไม่มีโค้ดข้างใน
            created_files.append(full_path)
        else:
            print(f"ข้าม (มีอยู่แล้ว): {full_path}")

    # สร้างโฟลเดอร์ว่างที่เหลือ (เช่น assets/images)
    for rel_dir in EMPTY_DIRS:
        full_dir = os.path.join(PROJECT_ROOT, rel_dir)
        os.makedirs(full_dir, exist_ok=True)
        created_dirs.append(full_dir)

    print("\n=== สร้างเสร็จแล้ว ===")
    print(f"ไฟล์ที่สร้างใหม่: {len(created_files)} ไฟล์")
    for f in created_files:
        print(f"  - {f}")
    print(f"\nโฟลเดอร์: {len(created_dirs)} โฟลเดอร์")
    for d in created_dirs:
        print(f"  - {d}")
    print(f"\nโครงสร้างทั้งหมดอยู่ใน: ./{PROJECT_ROOT}/")


if __name__ == "__main__":
    create_project_structure()
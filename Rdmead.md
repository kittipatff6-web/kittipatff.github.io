
```mermaid
erDiagram
    USERS {
        int user_id PK
        string username
        string password
        string full_name
        string email
        string role
    }
    STUDENTS {
        int student_id PK "FK -> Users.user_id"
        string student_code
        string class_room
    }
    TEACHERS {
        int teacher_id PK "FK -> Users.user_id"
        string teacher_code
    }

    ACTIVITY_TYPES {
        int type_id PK
        string type_name
    }

    ACADEMIC_YEARS {
        int year_id PK
        string year_name
        date start_date
        date end_date
        boolean is_active
    }

    ACTIVITIES {
        int activity_id PK
        string activity_code
        string name
        int type_id FK
        int year_id FK
        string description
        string location
        datetime start_datetime
        datetime end_datetime
        int max_participants
        string status
        int created_by FK
    }

    ACTIVITY_TEACHERS {
        int activity_id PK,FK
        int teacher_id PK,FK
        string role_in_activity
    }

    PARTICIPATIONS {
        int participation_id PK
        int student_id FK
        int activity_id FK
        datetime register_date
        string status
        datetime check_in_time
        numeric score
        numeric hours
    }

    USERS ||--o| STUDENTS : "เป็น"
    USERS ||--o| TEACHERS : "เป็น"
    ACTIVITY_TYPES ||--o{ ACTIVITIES : "จัดประเภทให้"
    ACADEMIC_YEARS ||--o{ ACTIVITIES : "อยู่ในปีการศึกษา"
    TEACHERS ||--o{ ACTIVITIES : "สร้างโดย"
    ACTIVITIES ||--o{ ACTIVITY_TEACHERS : "มีครูรับผิดชอบ"
    TEACHERS ||--o{ ACTIVITY_TEACHERS : "รับผิดชอบกิจกรรม"
    ACTIVITIES ||--o{ PARTICIPATIONS : "มีผู้เข้าร่วม"
    STUDENTS ||--o{ PARTICIPATIONS : "ลงทะเบียน"
```
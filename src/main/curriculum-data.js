'use strict';

/**
 * Official HCMUT K2024 Integrated Circuit Design (Thiết kế vi mạch - TKVM)
 * Curriculum Graph & Prerequisite Engine.
 * Source of truth: 2024_DD_TKVM.pdf (132.0 Credits, dated 13/04/2025).
 */

const CURRICULUM_META = Object.freeze({
  majorCode: 'TKVM',
  majorName: 'Thiết kế vi mạch',
  majorNameEn: 'Integrated Circuit Design',
  faculty: 'Khoa Điện - Điện tử',
  cohort: 'K2024',
  totalRequiredCredits: 132,
  compulsoryCredits: 108,
  electiveCredits: 24,
  source: '2024_DD_TKVM.pdf',
});

const SEMESTERS = Object.freeze([
  Object.freeze({ id: 'HK1', label: 'Học kỳ 1', order: 1 }),
  Object.freeze({ id: 'HK2', label: 'Học kỳ 2', order: 2 }),
  Object.freeze({ id: 'HK3', label: 'Học kỳ 3', order: 3 }),
  Object.freeze({ id: 'HK4', label: 'Học kỳ 4', order: 4 }),
  Object.freeze({ id: 'HK5', label: 'Học kỳ 5', order: 5 }),
  Object.freeze({ id: 'HK6', label: 'Học kỳ 6', order: 6 }),
  Object.freeze({ id: 'HK7', label: 'Học kỳ 7', order: 7 }),
  Object.freeze({ id: 'HK8', label: 'Học kỳ 8', order: 8 }),
  Object.freeze({ id: 'ELECTIVE', label: 'Tự chọn', order: 9 }),
]);

const GROUP_B_CODES = Object.freeze(['IM1023', 'IM1025', 'IM3001', 'IM1031']);
const GROUP_C_CODES = Object.freeze(['EN1003', 'ME1019']);
const GROUP_A_CODES = Object.freeze([
  'EE3041',
  'EE3213',
  'EE3215',
  'EE3217',
  'EE3219',
  'EE3221',
  'EE3223',
  'EE3225',
  'EE3227',
]);

const PE1_CODES = Object.freeze([
  'PE1009',
  'PE1011',
  'PE1013',
  'PE1021',
  'PE1015',
  'PE1017',
  'PE1025',
  'PE1019',
  'PE1027',
  'PE1053',
  'PE1057',
  'PE1061',
]);

const PE2_CODES = Object.freeze([
  'PE1037',
  'PE1041',
  'PE1033',
  'PE1045',
  'PE1043',
  'PE1039',
  'PE1035',
  'PE1049',
  'PE1051',
  'PE1055',
  'PE1063',
  'PE1059',
]);

const ELECTIVE_RULES = Object.freeze({
  groupB: Object.freeze({
    id: 'groupB',
    group: 'B',
    label: 'Tự chọn Nhóm B (Quản lý / Khởi nghiệp)',
    semester: 'HK5',
    requiredCredits: 3,
    codes: GROUP_B_CODES,
  }),
  groupC: Object.freeze({
    id: 'groupC',
    group: 'C',
    label: 'Tự chọn Nhóm C (Con người & Môi trường / Kỹ năng)',
    semester: 'HK6',
    requiredCredits: 3,
    codes: GROUP_C_CODES,
  }),
  groupA: Object.freeze({
    id: 'groupA',
    group: 'A',
    label: 'Tự chọn chuyên ngành (Nhóm A)',
    semester: 'HK7',
    requiredCredits: 9,
    codes: GROUP_A_CODES,
  }),
  free: Object.freeze({
    id: 'free',
    group: 'FREE',
    label: 'Tự chọn tự do',
    semester: 'HK8',
    requiredCredits: 9,
    codes: Object.freeze([]),
  }),
});

const NON_CREDIT_RULES = Object.freeze({
  gdqp: Object.freeze({
    id: 'gdqp',
    label: 'Giáo dục Quốc phòng',
    semester: 'HK2',
    requiredCount: 1,
    codes: Object.freeze(['MI1003']),
  }),
  pe1: Object.freeze({
    id: 'pe1',
    label: 'Giáo dục Thể chất (Học phần 1)',
    semester: 'HK1',
    requiredCount: 1,
    codes: PE1_CODES,
  }),
  pe2: Object.freeze({
    id: 'pe2',
    label: 'Giáo dục Thể chất (Học phần 2)',
    semester: 'HK2',
    requiredCount: 1,
    codes: PE2_CODES,
  }),
});

const CAREER_TRACKS = Object.freeze([
  Object.freeze({
    id: 'balanced',
    label: 'Cân bằng (Toàn diện TKVM)',
    description:
      'Lộ trình chuẩn cân bằng giữa thiết kế vi mạch số, SoC, kiểm định và vi mạch tương tự/RF.',
    recommendedGroupA: Object.freeze(['EE3213', 'EE3215', 'EE3227']),
    recommendedFree: Object.freeze(['EE3217', 'EE3223', 'EE3041']),
    recommendedGroupB: Object.freeze(['IM1025']),
    recommendedGroupC: Object.freeze(['ME1019']),
  }),
  Object.freeze({
    id: 'digital_rtl_soc',
    label: 'Vi mạch số / RTL / SoC',
    description:
      'Tập trung thiết kế RTL, kiến trúc hệ thống trên chip (SoC), FPGA và chuyên đề VLSI.',
    recommendedGroupA: Object.freeze(['EE3215', 'EE3213', 'EE3041']),
    recommendedFree: Object.freeze(['EE3227', 'EE3217', 'EE3219']),
    recommendedGroupB: Object.freeze(['IM1025']),
    recommendedGroupC: Object.freeze(['ME1019']),
  }),
  Object.freeze({
    id: 'analog_rf',
    label: 'Vi mạch tương tự & RF',
    description:
      'Định hướng thiết kế vi mạch tương tự, vi mạch cao tần/thông tin và tương thích điện từ (EMC).',
    recommendedGroupA: Object.freeze(['EE3223', 'EE3225', 'EE3227']),
    recommendedFree: Object.freeze(['EE3221', 'EE3217', 'EE3215']),
    recommendedGroupB: Object.freeze(['IM1023']),
    recommendedGroupC: Object.freeze(['EN1003']),
  }),
  Object.freeze({
    id: 'verification_embedded',
    label: 'Kiểm định (Verification) & FPGA',
    description:
      'Chuyên sâu kiểm định hệ thống số (DV/UVM), xử lý tín hiệu số trên FPGA và tích hợp SoC.',
    recommendedGroupA: Object.freeze(['EE3213', 'EE3041', 'EE3215']),
    recommendedFree: Object.freeze(['EE3217', 'EE3221', 'EE3227']),
    recommendedGroupB: Object.freeze(['IM1025']),
    recommendedGroupC: Object.freeze(['ME1019']),
  }),
]);

// Capstone / project / internship milestones in TKVM K2024
const CAPSTONE_CODES = Object.freeze(['EE3211', 'EE3209', 'EE4345', 'EE4349']);
const CAPSTONE_SET = new Set(CAPSTONE_CODES);

function p(code, type) {
  return Object.freeze({ code, type });
}

function makeCourse({
  code,
  name,
  nameEn,
  semester,
  credits,
  category,
  electiveGroup = null,
  honors = false,
  color = '#38bdf8',
  prerequisites = [],
}) {
  return Object.freeze({
    code,
    name,
    nameEn,
    semester,
    credits,
    category,
    electiveGroup,
    honors: Boolean(honors),
    color,
    prerequisites: Object.freeze(prerequisites),
  });
}

const COMPULSORY_COURSES = [
  // HK1 (17 TC)
  makeCourse({
    code: 'LA1003',
    name: 'Anh văn 1',
    nameEn: 'English 1',
    semester: 'HK1',
    credits: 2,
    category: 'compulsory',
    color: '#38bdf8',
  }),
  makeCourse({
    code: 'MT1007',
    name: 'Đại số Tuyến tính',
    nameEn: 'Linear Algebra',
    semester: 'HK1',
    credits: 3,
    category: 'compulsory',
    color: '#818cf8',
  }),
  makeCourse({
    code: 'MT1003',
    name: 'Giải tích 1',
    nameEn: 'Calculus 1',
    semester: 'HK1',
    credits: 4,
    category: 'compulsory',
    color: '#c084fc',
  }),
  makeCourse({
    code: 'PH1003',
    name: 'Vật lý 1',
    nameEn: 'General Physics 1',
    semester: 'HK1',
    credits: 4,
    category: 'compulsory',
    color: '#f472b6',
  }),
  makeCourse({
    code: 'PH1007',
    name: 'Thí nghiệm Vật lý',
    nameEn: 'General Physics Labs',
    semester: 'HK1',
    credits: 1,
    category: 'compulsory',
    color: '#22d3ee',
  }),
  makeCourse({
    code: 'EE1001',
    name: 'Nhập môn Về kỹ thuật',
    nameEn: 'Introduction to Electrical and Electronics Engineering',
    semester: 'HK1',
    credits: 3,
    category: 'compulsory',
    color: '#34d399',
  }),

  // HK2 (16 TC + MI1003 0 TC)
  makeCourse({
    code: 'LA1005',
    name: 'Anh văn 2',
    nameEn: 'English 2',
    semester: 'HK2',
    credits: 2,
    category: 'compulsory',
    color: '#38bdf8',
    prerequisites: [p('LA1003', 'TQ')],
  }),
  makeCourse({
    code: 'MT1005',
    name: 'Giải tích 2',
    nameEn: 'Calculus 2',
    semester: 'HK2',
    credits: 4,
    category: 'compulsory',
    color: '#818cf8',
    prerequisites: [p('MT1003', 'KN')],
  }),
  makeCourse({
    code: 'EE1007',
    name: 'Vật lý Bán dẫn',
    nameEn: 'Semiconductor Physics',
    semester: 'HK2',
    credits: 4,
    category: 'compulsory',
    color: '#c084fc',
  }),
  makeCourse({
    code: 'MT1009',
    name: 'Phương pháp tính',
    nameEn: 'Numerical Methods',
    semester: 'HK2',
    credits: 3,
    category: 'compulsory',
    color: '#f472b6',
    prerequisites: [p('MT1003', 'KN')],
  }),
  makeCourse({
    code: 'CH1003',
    name: 'Hóa đại cương',
    nameEn: 'General Chemistry',
    semester: 'HK2',
    credits: 3,
    category: 'compulsory',
    color: '#22d3ee',
  }),
  makeCourse({
    code: 'MI1003',
    name: 'Giáo dục Quốc phòng',
    nameEn: 'Military Training',
    semester: 'HK2',
    credits: 0,
    category: 'non_credit',
    color: '#94a3b8',
  }),

  // HK3 (17 TC)
  makeCourse({
    code: 'LA1007',
    name: 'Anh văn 3',
    nameEn: 'English 3',
    semester: 'HK3',
    credits: 2,
    category: 'compulsory',
    color: '#38bdf8',
    prerequisites: [p('LA1005', 'TQ')],
  }),
  makeCourse({
    code: 'MT2013',
    name: 'Xác suất và Thống kê',
    nameEn: 'Probability and Statistics',
    semester: 'HK3',
    credits: 4,
    category: 'compulsory',
    color: '#818cf8',
    prerequisites: [p('MT1007', 'KN')],
  }),
  makeCourse({
    code: 'EE2033',
    name: 'Giải tích mạch',
    nameEn: 'Electric Circuit Analysis',
    semester: 'HK3',
    credits: 3,
    category: 'compulsory',
    color: '#c084fc',
    prerequisites: [p('MT1005', 'KN')],
  }),
  makeCourse({
    code: 'EE1009',
    name: 'Kỹ thuật số',
    nameEn: 'Digital Designs',
    semester: 'HK3',
    credits: 3,
    category: 'compulsory',
    color: '#f472b6',
    prerequisites: [p('EE2031', 'KN'), p('EE1007', 'KN')],
  }),
  makeCourse({
    code: 'EE2081',
    name: 'Ngôn ngữ lập trình',
    nameEn: 'Programming Languages',
    semester: 'HK3',
    credits: 3,
    category: 'compulsory',
    color: '#22d3ee',
    prerequisites: [p('MT1009', 'KN')],
  }),
  makeCourse({
    code: 'SP1007',
    name: 'Pháp luật Việt Nam Đại cương',
    nameEn: 'Introduction to Vietnamese Law',
    semester: 'HK3',
    credits: 2,
    category: 'compulsory',
    color: '#fbbf24',
  }),

  // HK4 (17 TC)
  makeCourse({
    code: 'LA1009',
    name: 'Anh văn 4',
    nameEn: 'English 4',
    semester: 'HK4',
    credits: 2,
    category: 'compulsory',
    color: '#38bdf8',
    prerequisites: [p('LA1007', 'TQ')],
  }),
  makeCourse({
    code: 'EE2003',
    name: 'Trường điện từ',
    nameEn: 'Electromagnetic Field',
    semester: 'HK4',
    credits: 3,
    category: 'compulsory',
    color: '#818cf8',
    prerequisites: [p('MT1013', 'KN'), p('MT1005', 'KN')],
  }),
  makeCourse({
    code: 'EE2005',
    name: 'Tín hiệu và Hệ thống',
    nameEn: 'Signals and Systems',
    semester: 'HK4',
    credits: 3,
    category: 'compulsory',
    color: '#c084fc',
    prerequisites: [p('EE2031', 'KN'), p('EE2033', 'KN')],
  }),
  makeCourse({
    code: 'EE2039',
    name: 'Vi xử lý',
    nameEn: 'Microprocessor',
    semester: 'HK4',
    credits: 3,
    category: 'compulsory',
    honors: true,
    color: '#f472b6',
    prerequisites: [p('EE1009', 'SHT')],
  }),
  makeCourse({
    code: 'EE2035',
    name: 'Mạch điện tử',
    nameEn: 'Electronic Circuits',
    semester: 'HK4',
    credits: 3,
    category: 'compulsory',
    color: '#22d3ee',
    prerequisites: [p('EE2033', 'TQ'), p('EE1007', 'KN')],
  }),
  makeCourse({
    code: 'SP1031',
    name: 'Triết học Mác - Lênin',
    nameEn: 'Marxist - Leninist Philosophy',
    semester: 'HK4',
    credits: 3,
    category: 'compulsory',
    color: '#fbbf24',
  }),

  // HK5 (13 TC compulsory + 3 TC Group B = 16 TC)
  makeCourse({
    code: 'EE3201',
    name: 'Cơ sở thiết kế vi mạch',
    nameEn: 'Introduction to IC Design',
    semester: 'HK5',
    credits: 3,
    category: 'compulsory',
    honors: true,
    color: '#38bdf8',
    prerequisites: [p('EE1009', 'TQ'), p('EE2035', 'KN')],
  }),
  makeCourse({
    code: 'EE3203',
    name: 'Kiến trúc máy tính',
    nameEn: 'Computer Organization & Design',
    semester: 'HK5',
    credits: 3,
    category: 'compulsory',
    honors: true,
    color: '#818cf8',
    prerequisites: [p('EE2081', 'KN'), p('EE1009', 'TQ')],
  }),
  makeCourse({
    code: 'EE3205',
    name: 'Mạch điện tử nâng cao',
    nameEn: 'Advanced Electronic Circuits',
    semester: 'HK5',
    credits: 3,
    category: 'compulsory',
    honors: true,
    color: '#c084fc',
    prerequisites: [p('EE2033', 'KN'), p('EE2035', 'TQ')],
  }),
  makeCourse({
    code: 'EE2025',
    name: 'Thực tập Điện 1',
    nameEn: 'Electrical Workshop 1',
    semester: 'HK5',
    credits: 1,
    category: 'compulsory',
    honors: true,
    color: '#22d3ee',
    prerequisites: [p('EE2033', 'KN')],
  }),
  makeCourse({
    code: 'EE2023',
    name: 'Thực tập Điện tử 1',
    nameEn: 'Electronic Workshop 1',
    semester: 'HK5',
    credits: 1,
    category: 'compulsory',
    honors: true,
    color: '#34d399',
    prerequisites: [p('EE2033', 'KN')],
  }),
  makeCourse({
    code: 'SP1033',
    name: 'Kinh tế Chính trị Mác - Lênin',
    nameEn: 'Marxist - Leninist Political Economy',
    semester: 'HK5',
    credits: 2,
    category: 'compulsory',
    color: '#fbbf24',
    prerequisites: [p('SP1031', 'KN')],
  }),

  // HK6 (15 TC compulsory + 3 TC Group C = 18 TC)
  makeCourse({
    code: 'EE2015',
    name: 'Xử lý số Tín hiệu',
    nameEn: 'Digital Signal Processing',
    semester: 'HK6',
    credits: 3,
    category: 'compulsory',
    honors: true,
    color: '#38bdf8',
    prerequisites: [p('EE2005', 'SHT')],
  }),
  makeCourse({
    code: 'EE3117',
    name: 'Thiết kế Vi mạch số',
    nameEn: 'Digital IC Design',
    semester: 'HK6',
    credits: 3,
    category: 'compulsory',
    honors: true,
    color: '#818cf8',
    prerequisites: [
      p('EE3201', 'KN'),
      p('EE3165', 'KN'),
      p('EE4051', 'KN'),
      p('EE1009', 'TQ'),
    ],
  }),
  makeCourse({
    code: 'EE3207',
    name: 'Thiết kế vi mạch tương tự',
    nameEn: 'Analog IC Design',
    semester: 'HK6',
    credits: 3,
    category: 'compulsory',
    honors: true,
    color: '#c084fc',
    prerequisites: [p('EE3201', 'KN'), p('EE2035', 'TQ')],
  }),
  makeCourse({
    code: 'EE3021',
    name: 'Thực tập Điện tử 2',
    nameEn: 'Electronic Workshop 2',
    semester: 'HK6',
    credits: 1,
    category: 'compulsory',
    honors: true,
    color: '#22d3ee',
    prerequisites: [p('EE2023', 'KN')],
  }),
  makeCourse({
    code: 'SP1035',
    name: 'Chủ nghĩa Xã hội Khoa học',
    nameEn: 'Scientific Socialism',
    semester: 'HK6',
    credits: 2,
    category: 'compulsory',
    color: '#fbbf24',
    prerequisites: [p('SP1033', 'KN')],
  }),
  makeCourse({
    code: 'EE3211',
    name: 'Đồ án 1 (Thiết kế vi mạch)',
    nameEn: 'Project 1',
    semester: 'HK6',
    credits: 1,
    category: 'compulsory',
    honors: true,
    color: '#f472b6',
    prerequisites: [
      p('EE3205', 'KN'),
      p('EE3203', 'KN'),
      p('EE3201', 'KN'),
      p('EE2039', 'KN'),
      p('EE2035', 'TQ'),
    ],
  }),
  makeCourse({
    code: 'EE3209',
    name: 'Thực tập ngoài trường (Thiết kế vi mạch)',
    nameEn: 'Internship',
    semester: 'HK6',
    credits: 2,
    category: 'compulsory',
    honors: true,
    color: '#34d399',
    prerequisites: [
      p('EE3205', 'KN'),
      p('EE3203', 'KN'),
      p('EE3201', 'KN'),
      p('EE3211', 'SHT'),
    ],
  }),

  // HK7 (7 TC compulsory + 9 TC Group A = 16 TC)
  makeCourse({
    code: 'EE3025',
    name: 'Kỹ thuật Siêu cao tần',
    nameEn: 'Microwave Engineering',
    semester: 'HK7',
    credits: 3,
    category: 'compulsory',
    honors: true,
    color: '#38bdf8',
    prerequisites: [p('EE2035', 'TQ'), p('EE2003', 'TQ')],
  }),
  makeCourse({
    code: 'EE4345',
    name: 'Đồ án 2 (Thiết kế vi mạch)',
    nameEn: 'Project 2',
    semester: 'HK7',
    credits: 2,
    category: 'compulsory',
    honors: true,
    color: '#c084fc',
    prerequisites: [
      p('EE3207', 'KN'),
      p('EE3117', 'KN'),
      p('EE3211', 'TQ'),
      p('EE3209', 'SHT'),
      p('EE3201', 'TQ'),
    ],
  }),
  makeCourse({
    code: 'SP1039',
    name: 'Lịch sử Đảng Cộng sản Việt Nam',
    nameEn: 'History of Vietnamese Communist Party',
    semester: 'HK7',
    credits: 2,
    category: 'compulsory',
    color: '#fbbf24',
    prerequisites: [p('SP1035', 'KN')],
  }),

  // HK8 (6 TC compulsory + 9 TC Free = 15 TC)
  makeCourse({
    code: 'SP1037',
    name: 'Tư tưởng Hồ Chí Minh',
    nameEn: 'Ho Chi Minh Ideology',
    semester: 'HK8',
    credits: 2,
    category: 'compulsory',
    color: '#fbbf24',
    prerequisites: [p('SP1039', 'KN')],
  }),
  makeCourse({
    code: 'EE4349',
    name: 'Đồ án tốt nghiệp (Thiết kế vi mạch)',
    nameEn: 'Capstone Project',
    semester: 'HK8',
    credits: 4,
    category: 'compulsory',
    honors: true,
    color: '#f472b6',
    prerequisites: [p('EE3209', 'TQ'), p('EE4345', 'TQ')],
  }),
];

const ELECTIVE_COURSES = [
  // Group B (HK5, 3 TC required)
  makeCourse({
    code: 'IM1023',
    name: 'Quản lý Sản xuất cho Kỹ sư',
    nameEn: 'Production and Operations Management for Engineers',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'B',
    color: '#818cf8',
  }),
  makeCourse({
    code: 'IM1025',
    name: 'Quản lý Dự án cho Kỹ sư',
    nameEn: 'Project Management for Engineers',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'B',
    color: '#c084fc',
  }),
  makeCourse({
    code: 'IM3001',
    name: 'Quản trị Kinh doanh cho Kỹ sư',
    nameEn: 'Business Administration for Engineers',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'B',
    color: '#f472b6',
  }),
  makeCourse({
    code: 'IM1031',
    name: 'Khởi nghiệp và đổi mới sáng tạo',
    nameEn: 'Entrepreneurship and Innovation',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'B',
    color: '#22d3ee',
  }),

  // Group C (HK6, 3 TC required)
  makeCourse({
    code: 'EN1003',
    name: 'Con người và Môi trường',
    nameEn: 'Humans and The Environment',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'C',
    color: '#34d399',
  }),
  makeCourse({
    code: 'ME1019',
    name: 'Quản lý năng suất và chất lượng',
    nameEn: 'Quality and Productivity Management',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'C',
    color: '#fbbf24',
  }),

  // Group A (HK7, 9 TC required)
  makeCourse({
    code: 'EE3041',
    name: 'Xử lý Tín hiệu số với FPGA',
    nameEn: 'Digital Signal Processing on FPGA',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'A',
    color: '#38bdf8',
    prerequisites: [p('EE2015', 'TQ'), p('EE1009', 'TQ')],
  }),
  makeCourse({
    code: 'EE3213',
    name: 'Thiết kế và kiểm định hệ thống số',
    nameEn: 'Digital System Design and Verification',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'A',
    color: '#818cf8',
    prerequisites: [p('EE3203', 'KN'), p('EE1009', 'KN')],
  }),
  makeCourse({
    code: 'EE3215',
    name: 'Thiết kế hệ thống trên chip',
    nameEn: 'SoC Design',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'A',
    color: '#c084fc',
    prerequisites: [p('EE3203', 'KN'), p('EE2039', 'KN'), p('EE1009', 'KN')],
  }),
  makeCourse({
    code: 'EE3217',
    name: 'Trí tuệ nhân tạo trong thiết kế vi mạch',
    nameEn: 'AI in IC Design',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'A',
    color: '#f472b6',
    prerequisites: [p('EE3201', 'KN')],
  }),
  makeCourse({
    code: 'EE3219',
    name: 'Máy tính lượng tử',
    nameEn: 'Introduction to Quantum Computing',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'A',
    color: '#22d3ee',
    prerequisites: [p('EE3201', 'KN')],
  }),
  makeCourse({
    code: 'EE3221',
    name: 'Thông tin số',
    nameEn: 'Digital Communication',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'A',
    color: '#34d399',
    prerequisites: [p('EE2005', 'TQ')],
  }),
  makeCourse({
    code: 'EE3223',
    name: 'Vi mạch thông tin',
    nameEn: 'Integrated Circuits for Communications',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'A',
    color: '#fbbf24',
    prerequisites: [p('EE3025', 'SHT'), p('EE2035', 'KN')],
  }),
  makeCourse({
    code: 'EE3225',
    name: 'Tương thích điện từ',
    nameEn: 'Electromagnetic Compatibility',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'A',
    color: '#fb7185',
    prerequisites: [p('EE2003', 'KN')],
  }),
  makeCourse({
    code: 'EE3227',
    name: 'Chuyên đề thiết kế vi mạch',
    nameEn: 'Advanced topics in VLSI Design',
    semester: 'ELECTIVE',
    credits: 3,
    category: 'elective',
    electiveGroup: 'A',
    color: '#38bdf8',
    prerequisites: [p('EE3201', 'KN')],
  }),
];

const PE_COURSES = [
  // GDTC Học phần 1 (HK1, choose 1 of 12, 0 TC)
  makeCourse({ code: 'PE1009', name: 'Bóng đá (Học phần 1)', nameEn: 'Football', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1011', name: 'Bóng chuyền (Học phần 1)', nameEn: 'Volleyball', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1013', name: 'Bóng bàn (Học phần 1)', nameEn: 'Table tennis', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1021', name: 'Aerobic (Học phần 1)', nameEn: 'Aerobic', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1015', name: 'Bóng rổ (Học phần 1)', nameEn: 'Basketball', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1017', name: 'Cầu lông (Học phần 1)', nameEn: 'Badminton', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1025', name: 'Điền kinh (Học phần 1)', nameEn: 'Athletics', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1019', name: 'Bơi (Học phần 1)', nameEn: 'Swimming', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1027', name: 'Quần vợt (Học phần 1)', nameEn: 'Tennis', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1053', name: 'Cờ vua (Học phần 1)', nameEn: 'Chess (study part 1)', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1057', name: 'Bowling (Học phần 1)', nameEn: 'Bowling (Part 1)', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),
  makeCourse({ code: 'PE1061', name: 'Pickleball (Học phần 1)', nameEn: 'Pickleball (Part 1)', semester: 'HK1', credits: 0, category: 'non_credit', electiveGroup: 'PE1', color: '#94a3b8' }),

  // GDTC Học phần 2 (HK2, choose 1 of 12, 0 TC)
  makeCourse({ code: 'PE1037', name: 'Bóng bàn (Học phần 2)', nameEn: 'Table tennis', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1041', name: 'Cầu lông (Học phần 2)', nameEn: 'Badminton', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1033', name: 'Bóng đá (Học phần 2)', nameEn: 'Football', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1045', name: 'Aerobic (Học phần 2)', nameEn: 'Aerobic', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1043', name: 'Bơi (Học phần 2)', nameEn: 'Swimming', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1039', name: 'Bóng rổ (Học phần 2)', nameEn: 'Basketball', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1035', name: 'Bóng chuyền (Học phần 2)', nameEn: 'Volleyball', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1049', name: 'Điền kinh (Học phần 2)', nameEn: 'Athletics', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1051', name: 'Quần vợt (Học phần 2)', nameEn: 'Tennis', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1055', name: 'Cờ vua (Học phần 2)', nameEn: 'Chess (study part 2)', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1063', name: 'Pickleball (Học phần 2)', nameEn: 'Pickleball (Part 2)', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
  makeCourse({ code: 'PE1059', name: 'Bowling (Học phần 2)', nameEn: 'Bowling (Part 2)', semester: 'HK2', credits: 0, category: 'non_credit', electiveGroup: 'PE2', color: '#94a3b8' }),
];

const COURSES = Object.freeze([
  ...COMPULSORY_COURSES,
  ...ELECTIVE_COURSES,
  ...PE_COURSES,
]);

const COURSE_BY_CODE = new Map(COURSES.map((course) => [course.code, course]));

// Reverse adjacency list on strict (TQ and SHT) edges for downstream / capstone blocking analysis
const STRICT_DEPENDENTS_MAP = new Map();
for (const course of COURSES) {
  for (const prereq of course.prerequisites) {
    if (prereq.type !== 'TQ' && prereq.type !== 'SHT') continue;
    if (!STRICT_DEPENDENTS_MAP.has(prereq.code)) {
      STRICT_DEPENDENTS_MAP.set(prereq.code, []);
    }
    STRICT_DEPENDENTS_MAP.get(prereq.code).push({
      code: course.code,
      type: prereq.type,
    });
  }
}

function normalizeCode(code) {
  if (typeof code !== 'string') return '';
  return code.trim().toUpperCase();
}

function toCodeSet(input) {
  const result = new Set();
  if (!input) return result;
  if (input instanceof Set || Array.isArray(input)) {
    for (const item of input) {
      const normalized = normalizeCode(item);
      if (normalized) result.add(normalized);
    }
    return result;
  }
  if (typeof input === 'string') {
    const normalized = normalizeCode(input);
    if (normalized) result.add(normalized);
  }
  return result;
}

function getCourseByCode(code) {
  const normalized = normalizeCode(code);
  if (!normalized) return null;
  return COURSE_BY_CODE.get(normalized) || null;
}

/**
 * Evaluate registration eligibility for a course given completed and currently enrolled course codes.
 * - TQ  (Tiên quyết): must be in completedCodes
 * - SHT (Song hành):  must be in completedCodes OR enrolledCodes
 * - KN  (Khuyến nghị): advisory only; reported in missingKN, never blocks eligible
 */
function evaluateEligibility(courseCode, completedCodes = [], enrolledCodes = []) {
  const course = getCourseByCode(courseCode);
  if (!course) {
    return {
      eligible: false,
      blockedByTQ: [],
      missingSHT: [],
      missingKN: [],
    };
  }

  const completedSet = toCodeSet(completedCodes);
  const enrolledSet = toCodeSet(enrolledCodes);

  const blockedByTQ = [];
  const missingSHT = [];
  const missingKN = [];

  for (const prereq of course.prerequisites) {
    const reqCode = normalizeCode(prereq.code);
    if (!reqCode) continue;

    if (prereq.type === 'TQ') {
      if (!completedSet.has(reqCode) && !blockedByTQ.includes(reqCode)) {
        blockedByTQ.push(reqCode);
      }
    } else if (prereq.type === 'SHT') {
      if (
        !completedSet.has(reqCode) &&
        !enrolledSet.has(reqCode) &&
        !missingSHT.includes(reqCode)
      ) {
        missingSHT.push(reqCode);
      }
    } else if (prereq.type === 'KN') {
      if (!completedSet.has(reqCode) && !missingKN.includes(reqCode)) {
        missingKN.push(reqCode);
      }
    }
  }

  return {
    eligible: blockedByTQ.length === 0 && missingSHT.length === 0,
    blockedByTQ,
    missingSHT,
    missingKN,
  };
}

/**
 * Cycle-safe traversal of strict (TQ/SHT) downstream dependents.
 * Returns { direct, transitive, blocksCapstone }.
 */
function getDownstreamDependents(courseCode) {
  const code = normalizeCode(courseCode);
  if (!code || !COURSE_BY_CODE.has(code)) {
    return { direct: [], transitive: [], blocksCapstone: false };
  }

  const directEdges = STRICT_DEPENDENTS_MAP.get(code) || [];
  const direct = [];
  for (const edge of directEdges) {
    if (edge.code !== code && !direct.includes(edge.code)) {
      direct.push(edge.code);
    }
  }

  const visited = new Set([code]);
  const transitive = [];
  const queue = [...direct];

  for (const d of direct) {
    visited.add(d);
  }

  while (queue.length > 0) {
    const current = queue.shift();
    transitive.push(current);
    const nextEdges = STRICT_DEPENDENTS_MAP.get(current) || [];
    for (const edge of nextEdges) {
      if (!visited.has(edge.code)) {
        visited.add(edge.code);
        queue.push(edge.code);
      }
    }
  }

  const blocksCapstone = transitive.some((depCode) => CAPSTONE_SET.has(depCode));

  return { direct, transitive, blocksCapstone };
}

function computeMaxUncompletedDepth(startCode, completedSet) {
  const memo = new Map();

  function dfs(nodeCode, pathSet) {
    if (memo.has(nodeCode)) return memo.get(nodeCode);
    const edges = STRICT_DEPENDENTS_MAP.get(nodeCode) || [];
    let best = 0;

    for (const edge of edges) {
      if (completedSet.has(edge.code) || pathSet.has(edge.code)) continue;
      pathSet.add(edge.code);
      const childDepth = 1 + dfs(edge.code, pathSet);
      pathSet.delete(edge.code);
      if (childDepth > best) best = childDepth;
    }

    memo.set(nodeCode, best);
    return best;
  }

  return dfs(startCode, new Set([startCode]));
}

/**
 * Deterministic bottleneck score for an uncompleted course based on:
 * - Remaining uncompleted downstream dependents (strict TQ/SHT graph)
 * - Direct TQ vs SHT fan-out weight
 * - Maximum remaining uncompleted dependency chain depth
 * - Whether it blocks an uncompleted capstone milestone (EE3211, EE3209, EE4345, EE4349)
 * - Compulsory course bonus
 * Returns 0 if unknown, already completed, or has no uncompleted downstream dependents.
 */
function computeBottleneckScore(courseCode, completedCodes = []) {
  const code = normalizeCode(courseCode);
  const course = COURSE_BY_CODE.get(code);
  if (!course) return 0;

  const completedSet = toCodeSet(completedCodes);
  if (completedSet.has(code)) return 0;

  // Traverse strict (TQ/SHT) downstream dependents, stopping at already-completed intermediate nodes
  const visited = new Set([code]);
  const remTransitive = [];
  const queue = [];
  const directEdges = STRICT_DEPENDENTS_MAP.get(code) || [];

  let remTqDirect = 0;
  let remShtDirect = 0;
  for (const edge of directEdges) {
    if (completedSet.has(edge.code)) continue;
    if (edge.type === 'TQ') remTqDirect += 1;
    else if (edge.type === 'SHT') remShtDirect += 1;
    if (!visited.has(edge.code)) {
      visited.add(edge.code);
      queue.push(edge.code);
    }
  }

  while (queue.length > 0) {
    const current = queue.shift();
    remTransitive.push(current);
    const nextEdges = STRICT_DEPENDENTS_MAP.get(current) || [];
    for (const edge of nextEdges) {
      if (completedSet.has(edge.code) || visited.has(edge.code)) continue;
      visited.add(edge.code);
      queue.push(edge.code);
    }
  }

  if (remTransitive.length === 0) return 0;

  const maxDepth = computeMaxUncompletedDepth(code, completedSet);
  const blocksUncompletedCapstone = remTransitive.some((c) => CAPSTONE_SET.has(c));

  const raw =
    remTransitive.length * 5 +
    remTqDirect * 4 +
    remShtDirect * 2 +
    maxDepth * 3 +
    (blocksUncompletedCapstone ? 30 : 0) +
    (course.category === 'compulsory' ? 5 : 0);

  return Math.round(raw * 10) / 10;
}

module.exports = {
  CURRICULUM_META,
  SEMESTERS,
  CAREER_TRACKS,
  ELECTIVE_RULES,
  NON_CREDIT_RULES,
  CAPSTONE_CODES,
  COURSES,
  getCourseByCode,
  evaluateEligibility,
  getDownstreamDependents,
  computeBottleneckScore,
};

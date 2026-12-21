const PORTALS = [
  {
    id: 'lms',
    name: 'BK-LMS',
    shortLabel: 'LMS',
    description: 'Hệ Thống Hỗ Trợ Giảng Dạy Và Học Tập (BKeL)',
    url: 'https://lms.hcmut.edu.vn/my/',
    hosts: ['lms.hcmut.edu.vn', 'e-learning.hcmut.edu.vn'],
    shortcut: 'Ctrl+1',
  },
  {
    id: 'stinfo',
    name: 'Thông tin SV',
    shortLabel: 'SV',
    description: 'Xem thông tin SV, TKB, Lịch thi, Bảng điểm',
    url: 'https://mybk.hcmut.edu.vn/app/',
    hosts: ['mybk.hcmut.edu.vn'],
    pathPrefix: '/app',
    shortcut: 'Ctrl+2',
  },
  {
    id: 'dkmh',
    name: 'Đăng ký Môn học',
    shortLabel: 'ĐKMH',
    description: 'Đăng ký Kế hoạch học tập, Đăng ký môn học',
    url: 'https://mybk.hcmut.edu.vn/dkmh/home.action',
    hosts: ['mybk.hcmut.edu.vn'],
    pathPrefix: '/dkmh',
    shortcut: 'Ctrl+3',
  },
  {
    id: 'mybk',
    name: 'MyBK',
    shortLabel: 'MyBK',
    description: 'Cổng tổng hợp My Bach Khoa',
    url: 'https://mybk.hcmut.edu.vn/my/index.action',
    hosts: ['mybk.hcmut.edu.vn'],
    shortcut: 'Ctrl+4',
  },
  {
    id: 'bkpay',
    name: 'BKPay',
    shortLabel: 'Pay',
    description: 'Cổng thanh toán học phí trực tuyến',
    url: 'https://bkpay.hcmut.edu.vn/',
    hosts: ['bkpay.hcmut.edu.vn'],
    shortcut: 'Ctrl+5',
  },
];

function getPortalById(id) {
  return PORTALS.find((p) => p.id === id) || PORTALS[0];
}

function isHcmutUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      (parsed.hostname === 'hcmut.edu.vn' || parsed.hostname.endsWith('.hcmut.edu.vn'))
    );
  } catch {
    return false;
  }
}

function isSsoUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname === 'sso.hcmut.edu.vn';
  } catch {
    return false;
  }
}

function isLmsLoginUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      (parsed.hostname === 'lms.hcmut.edu.vn' || parsed.hostname === 'e-learning.hcmut.edu.vn') &&
      parsed.pathname.includes('/login')
    );
  } catch {
    return false;
  }
}

function matchPortalIdForUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname === 'lms.hcmut.edu.vn' || parsed.hostname === 'e-learning.hcmut.edu.vn') {
      return 'lms';
    }
    if (parsed.hostname === 'bkpay.hcmut.edu.vn') {
      return 'bkpay';
    }
    if (parsed.hostname === 'mybk.hcmut.edu.vn') {
      if (parsed.pathname.startsWith('/dkmh')) {
        return 'dkmh';
      }
      if (parsed.pathname.startsWith('/app') || parsed.pathname.startsWith('/stinfo')) {
        return 'stinfo';
      }
      return 'mybk';
    }
    return null;
  } catch {
    return null;
  }
}

module.exports = {
  PORTALS,
  getPortalById,
  isHcmutUrl,
  isSsoUrl,
  isLmsLoginUrl,
  matchPortalIdForUrl,
};

export type GuideRoleKey = 'owner' | 'staff' | 'teacher' | 'parent' | 'student';

export interface GuideStep {
  title: string;
  description: string;
  href: string;
  actionLabel: string;
  tip?: string;
}

export interface GuideFaq {
  question: string;
  answer: string;
}

export interface RoleGuide {
  key: GuideRoleKey;
  label: string;
  shortLabel: string;
  summary: string;
  steps: GuideStep[];
  faqs: GuideFaq[];
}

export function resolveGuideRole(role?: string | null): GuideRoleKey {
  const normalized = (role || '').toLowerCase().trim();
  if (normalized === 'super_admin' || normalized === 'admin' || normalized === 'owner') {
    return 'owner';
  }
  if (normalized === 'staff') {
    return 'staff';
  }
  if (normalized === 'teacher' || normalized === 'tutor') {
    return 'teacher';
  }
  if (normalized === 'parent') {
    return 'parent';
  }
  return 'student';
}

export function canBrowseAllGuides(role?: string | null): boolean {
  const normalized = (role || '').toLowerCase().trim();
  return (
    normalized === 'super_admin' ||
    normalized === 'admin' ||
    normalized === 'owner' ||
    normalized === 'staff'
  );
}

export const ROLE_GUIDES: Record<GuideRoleKey, RoleGuide> = {
  owner: {
    key: 'owner',
    label: 'Chủ trung tâm & Quản trị viên',
    shortLabel: 'Quản trị',
    summary:
      'Theo dõi doanh thu, công nợ học phí, cấu hình thông tin ngân hàng VietQR, quản lý tài khoản và kiểm tra nhật ký hệ thống.',
    steps: [
      {
        title: 'Cấu hình tài khoản ngân hàng VietQR',
        description:
          'Bấm nút Cài đặt VietQR ngay trên trang Tài chính để điền Tên ngân hàng, Số tài khoản và Chủ tài khoản. Hệ thống sẽ tự sinh mã VietQR trên hóa đơn, phiếu báo và cổng phụ huynh.',
        href: '/dashboard/admin/finance',
        actionLabel: 'Mở Tài chính',
        tip: 'Sau khi lưu, hãy mở thử 1 hóa đơn chưa đóng và quét mã bằng app ngân hàng để kiểm tra.',
      },
      {
        title: 'Theo dõi tổng quan doanh thu & công nợ',
        description:
          'Xem nhanh tổng phải thu, đã thu, còn nợ theo từng tháng và từng lớp học; phát hiện sớm các hóa đơn quá hạn.',
        href: '/dashboard/admin/finance',
        actionLabel: 'Mở Tài chính',
      },
      {
        title: 'Quản lý tài khoản & cấp mật khẩu tạm',
        description:
          'Tạo tài khoản nhân sự, đặt lại mật khẩu tạm cho giáo viên hoặc phụ huynh và kiểm soát vai trò truy cập.',
        href: '/dashboard/users',
        actionLabel: 'Quản lý tài khoản',
        tip: 'Gửi mật khẩu tạm riêng từng người và nhắc đổi mật khẩu ngay tại Hồ sơ cá nhân → Bảo mật.',
      },
      {
        title: 'Kiểm tra nhật ký thao tác hệ thống',
        description:
          'Rà soát lịch sử thu tiền, hủy hóa đơn, thay đổi ghi danh và phân quyền để đảm bảo minh bạch vận hành.',
        href: '/dashboard/admin/audit',
        actionLabel: 'Xem Nhật ký',
      },
    ],
    faqs: [
      {
        question: 'Làm sao để mã VietQR tự điền đúng số tiền và nội dung chuyển khoản?',
        answer:
          'Bạn chỉ cần điền đúng Tên ngân hàng, Số tài khoản và Chủ tài khoản tại Cài đặt → Thông tin chung. Hệ thống sẽ tự tạo mã QR chuẩn NAPAS 247 gắn sẵn số tiền còn nợ và mã hóa đơn/mã học sinh.',
      },
      {
        question: 'Học sinh học 2–3 lớp cùng lúc có bị gộp chung hóa đơn không?',
        answer:
          'Không. Hệ thống tách hóa đơn riêng theo từng lớp và từng tháng. Phụ huynh có thể đóng riêng cho từng lớp mà không bị lẫn công nợ.',
      },
      {
        question: 'Khi hủy hóa đơn đã thu tiền thì xử lý thế nào?',
        answer:
          'Hóa đơn đã thanh toán cần hoàn tiền trước hoặc hủy theo đúng quy trình trên màn hình Tài chính để công nợ và báo cáo không bị lệch.',
      },
    ],
  },
  staff: {
    key: 'staff',
    label: 'Lễ tân & Vận hành',
    shortLabel: 'Lễ tân',
    summary:
      'Tiếp nhận học sinh mới, xếp lớp hoặc chuyển lớp, thu học phí đa lớp, in biên lai và đối soát sao kê ngân hàng.',
    steps: [
      {
        title: 'Tiếp nhận & cập nhật hồ sơ học sinh',
        description:
          'Tạo hồ sơ học sinh mới, cập nhật số điện thoại phụ huynh và theo dõi trạng thái đang học, bảo lưu hoặc học lại.',
        href: '/dashboard/admin/reception',
        actionLabel: 'Mở Tiếp nhận',
      },
      {
        title: 'Xếp lớp, chuyển lớp và nghỉ học',
        description:
          'Ghi danh học sinh vào lớp chính hoặc lớp học kèm, chuyển lớp khi đổi ca học mà vẫn giữ nguyên lịch sử cũ.',
        href: '/dashboard/admin/enrollments',
        actionLabel: 'Quản lý ghi danh',
      },
      {
        title: 'Lập hóa đơn, thu học phí & gửi mã VietQR',
        description:
          'Tạo hóa đơn theo tháng và lớp (tự áp dụng đơn giá chuẩn và mức giảm giá nếu có), bấm Mã QR để gửi phụ huynh hoặc ghi nhận thu tiền mặt/chuyển khoản.',
        href: '/dashboard/admin/finance',
        actionLabel: 'Mở Tài chính',
        tip: 'Với học sinh học nhiều lớp, kiểm tra đúng tên lớp trước khi xác nhận phân bổ tiền.',
      },
      {
        title: 'In biên lai & đối soát sao kê ngân hàng',
        description:
          'Trong tab Thanh toán bấm In biên lai để đưa phụ huynh; dùng tab Đối soát ngân hàng để tải sao kê và khớp giao dịch tự động, tránh thu trùng.',
        href: '/dashboard/admin/finance',
        actionLabel: 'Thu tiền & Đối soát',
      },
    ],
    faqs: [
      {
        question: 'Phụ huynh quên mật khẩu đăng nhập thì lễ tân hỗ trợ thế nào?',
        answer:
          'Vào Quản lý người dùng, tìm theo tên hoặc số điện thoại phụ huynh, chọn Đặt lại mật khẩu và gửi mật khẩu tạm riêng qua Zalo. Nhắc phụ huynh đổi lại mật khẩu sau khi vào app.',
      },
      {
        question: 'Làm sao gửi nhanh mã QR đóng học phí cho phụ huynh qua Zalo?',
        answer:
          'Tại Tài chính → tab Hóa đơn, bấm nút Mã QR ở dòng hóa đơn chưa đóng. Bạn có thể chụp ảnh mã QR gửi Zalo hoặc bấm sao chép số tài khoản và nội dung chuyển khoản.',
      },
      {
        question: 'Nếu học sinh đã nghỉ học giữa tháng thì có bị tạo hóa đơn tháng sau không?',
        answer:
          'Khi lễ tân chuyển trạng thái ghi danh của lớp đó sang Đã nghỉ, hệ thống sẽ không tạo hóa đơn tháng mới cho lớp đã nghỉ.',
      },
    ],
  },
  teacher: {
    key: 'teacher',
    label: 'Giáo viên',
    shortLabel: 'Giáo viên',
    summary:
      'Xem danh sách lớp được phân công, điểm danh nhanh ngay trên điện thoại và nhập điểm kiểm tra cho học sinh.',
    steps: [
      {
        title: 'Xem danh sách lớp và sĩ số',
        description:
          'Kiểm tra tất cả các lớp chính và lớp học kèm đang phụ trách, xem danh sách học sinh và thông tin cơ bản của từng lớp.',
        href: '/dashboard/teacher/classes',
        actionLabel: 'Lớp của tôi',
      },
      {
        title: 'Điểm danh đầu buổi học',
        description:
          'Chọn lớp và ngày học, đánh dấu Có mặt, Đi muộn, Vắng có phép hoặc Vắng không phép rồi bấm Lưu điểm danh.',
        href: '/dashboard/attendance/mark',
        actionLabel: 'Điểm danh ngay',
        tip: 'Trên điện thoại, nút Lưu luôn cố định ở cuối màn hình để bạn thao tác nhanh bằng một tay.',
      },
      {
        title: 'Nhập điểm kiểm tra & nhận xét',
        description:
          'Chọn lớp, môn học và kỳ học để nhập điểm trực tiếp theo bảng hoặc chỉnh sửa điểm đã lưu.',
        href: '/dashboard/grades/entry',
        actionLabel: 'Nhập điểm',
      },
      {
        title: 'Theo dõi lịch dạy hằng tuần',
        description:
          'Xem lịch dạy theo ngày và khung giờ để chủ động chuẩn bị bài giảng và phòng học.',
        href: '/dashboard/timetable',
        actionLabel: 'Xem lịch dạy',
      },
    ],
    faqs: [
      {
        question: 'Điểm danh nhầm một học sinh thì có sửa lại được không?',
        answer:
          'Có. Bạn chỉ cần chọn lại đúng lớp và đúng ngày học tại mục Điểm danh, đổi trạng thái của học sinh đó và bấm Lưu lại.',
      },
      {
        question: 'Tại sao tôi không thấy lớp của giáo viên khác?',
        answer:
          'Hệ thống bảo mật theo phân công: giáo viên chỉ xem và thao tác trên các lớp mình được phân công giảng dạy.',
      },
      {
        question: 'Đổi mật khẩu tài khoản giáo viên ở đâu?',
        answer:
          'Bấm vào ảnh đại diện ở góc trên bên phải → Hồ sơ cá nhân → tab Bảo mật để đổi mật khẩu mới.',
      },
    ],
  },
  parent: {
    key: 'parent',
    label: 'Phụ huynh',
    shortLabel: 'Phụ huynh',
    summary:
      'Theo dõi lịch học, chuyên cần, kết quả học tập và xem công nợ học phí từng lớp kèm mã VietQR chuyển khoản nhanh.',
    steps: [
      {
        title: 'Xem tổng quan tình hình học tập của con',
        description:
          'Trang Phụ huynh hiển thị nhanh tỷ lệ chuyên cần, điểm trung bình, số lớp đang theo học và thông báo mới nhất.',
        href: '/dashboard/parent',
        actionLabel: 'Cổng Phụ huynh',
        tip: 'Nếu gia đình có nhiều con học tại trung tâm, bấm chọn tên từng con ở đầu trang để chuyển đổi.',
      },
      {
        title: 'Xem học phí theo từng lớp & quét mã VietQR',
        description:
          'Mở mục Học phí để xem chi tiết từng hóa đơn theo tháng và lớp. Với hóa đơn chưa đóng, bấm Thanh toán QR để mở mã VietQR có sẵn số tiền và nội dung.',
        href: '/dashboard/parent/finance',
        actionLabel: 'Xem học phí',
      },
      {
        title: 'Theo dõi lịch học hằng tuần',
        description:
          'Kiểm tra khung giờ học các lớp chính và lớp học kèm trong tuần để tiện đưa đón con.',
        href: '/dashboard/timetable',
        actionLabel: 'Xem lịch học',
      },
      {
        title: 'Đổi mật khẩu sau lần đăng nhập đầu tiên',
        description:
          'Vào Hồ sơ cá nhân → Bảo mật để đổi từ mật khẩu tạm sang mật khẩu riêng dễ nhớ và an toàn hơn.',
        href: '/dashboard/profile',
        actionLabel: 'Đổi mật khẩu',
      },
    ],
    faqs: [
      {
        question: 'Quét mã VietQR chuyển khoản xong thì bao lâu hệ thống cập nhật Đã đóng?',
        answer:
          'Sau khi chuyển khoản thành công, lễ tân trung tâm sẽ đối soát sao kê ngân hàng và xác nhận hóa đơn trong ngày (hoặc trong ca làm việc gần nhất). Vui lòng giữ nguyên nội dung chuyển khoản hệ thống tạo sẵn để khớp tự động nhanh nhất.',
      },
      {
        question: 'Con tôi học 2 lớp thì đóng tiền gộp 1 lần hay đóng từng hóa đơn?',
        answer:
          'Bạn nên quét mã VietQR theo từng hóa đơn lớp để hệ thống nhận diện chính xác lớp nào đã đóng. Nếu đã lỡ chuyển gộp, hãy nhắn lễ tân kèm ảnh biên lai để hỗ trợ phân bổ.',
      },
      {
        question: 'Không thấy tên con hoặc thiếu một lớp con đang học thì làm sao?',
        answer:
          'Hãy nhắn tin hoặc gọi lễ tân trung tâm cung cấp họ tên con và số điện thoại phụ huynh để lễ tân kiểm tra liên kết tài khoản.',
      },
    ],
  },
  student: {
    key: 'student',
    label: 'Học sinh',
    shortLabel: 'Học sinh',
    summary:
      'Xem thời khóa biểu hằng tuần, theo dõi kết quả kiểm tra, chuyên cần và thông báo từ giáo viên.',
    steps: [
      {
        title: 'Xem bảng tin học tập hằng ngày',
        description:
          'Theo dõi nhanh các lớp đang học, lịch buổi học gần nhất và thông báo mới từ trung tâm.',
        href: '/dashboard/student',
        actionLabel: 'Cổng Học sinh',
      },
      {
        title: 'Kiểm tra thời khóa biểu tuần',
        description:
          'Xem giờ học, tên lớp và phòng học của các môn đang theo học để không bỏ lỡ buổi nào.',
        href: '/dashboard/my-schedule',
        actionLabel: 'Lịch học của tôi',
      },
      {
        title: 'Xem điểm kiểm tra & chuyên cần',
        description:
          'Tra cứu điểm từng môn, từng đợt kiểm tra và lịch sử đi học để tự đánh giá tiến độ.',
        href: '/dashboard/grades',
        actionLabel: 'Xem kết quả',
      },
      {
        title: 'Bảo mật tài khoản cá nhân',
        description:
          'Đổi mật khẩu định kỳ tại Hồ sơ cá nhân và không chia sẻ mật khẩu cho bạn khác.',
        href: '/dashboard/profile',
        actionLabel: 'Hồ sơ cá nhân',
      },
    ],
    faqs: [
      {
        question: 'Học sinh có xem được thông tin học phí hoặc điểm của bạn khác không?',
        answer:
          'Không. Tài khoản học sinh chỉ xem được lịch học, điểm số và chuyên cần của chính mình.',
      },
      {
        question: 'Em quên mật khẩu đăng nhập thì làm thế nào?',
        answer:
          'Nhờ phụ huynh hoặc nhắn trực tiếp cô lễ tân trung tâm đặt lại mật khẩu tạm, sau đó đăng nhập và đổi lại mật khẩu mới.',
      },
    ],
  },
};

export const ROLE_GUIDE_ORDER: GuideRoleKey[] = ['owner', 'staff', 'teacher', 'parent', 'student'];

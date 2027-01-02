import Link from 'next/link';
import PublicHeader from '@/components/PublicHeader';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

export default function PrivacyPage() {
  return (
    <div className="flex flex-col min-h-screen bg-stone-50 dark:bg-stone-950">
      <PublicHeader />
      <main className="flex-1 container max-w-4xl px-4 py-12 md:py-16 space-y-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-stone-500 hover:text-amber-600 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Quay lại trang chủ
        </Link>

        <div className="rounded-3xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-10 space-y-6 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-stone-900 dark:text-white">
                Chính sách Bảo mật
              </h1>
              <p className="text-xs text-stone-500 mt-0.5">
                Cập nhật lần cuối: 01/01/2027 • Trung tâm Giáo dục Bùi Hoàng (BH-EDU)
              </p>
            </div>
          </div>

          <div className="space-y-5 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                1. Phạm vi thông tin thu thập
              </h2>
              <p>
                Hệ thống BH-EDU chỉ thu thập và lưu trữ thông tin cần thiết phục vụ công tác giảng
                dạy và quản lý học tập gồm: họ tên, mã học sinh, thông tin liên hệ của phụ huynh/học
                sinh, lịch học, điểm danh, điểm số và lịch sử học phí nội bộ.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                2. Mục đích sử dụng &amp; phân quyền truy cập
              </h2>
              <p>
                Dữ liệu được phân quyền chặt chẽ theo từng vai trò (Quản trị, Lễ tân, Giáo viên, Gia
                sư, Phụ huynh, Học sinh). Phụ huynh và học sinh chỉ xem được thông tin liên quan tới
                chính mình; giáo viên chỉ truy cập dữ liệu các lớp được phân công.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                3. Bảo mật &amp; chia sẻ dữ liệu
              </h2>
              <p>
                BH-EDU không mua bán hay chia sẻ thông tin cá nhân của học sinh và phụ huynh cho bên
                thứ ba vì mục đích thương mại. Mọi kết nối tới máy chủ và ứng dụng di động đều được
                mã hóa qua HTTPS và xác thực phiên đăng nhập an toàn.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                4. Liên hệ hỗ trợ dữ liệu cá nhân
              </h2>
              <p>
                Nếu cần cập nhật, điều chỉnh hoặc yêu cầu xóa thông tin tài khoản, Quý phụ huynh và
                học sinh vui lòng liên hệ Trung tâm Giáo dục Bùi Hoàng qua email{' '}
                <strong className="text-amber-700 dark:text-amber-400">contact@bhedu.vn</strong>{' '}
                hoặc hotline{' '}
                <strong className="text-amber-700 dark:text-amber-400">0899 060 686</strong>.
              </p>
            </section>
          </div>
        </div>
      </main>
      <footer className="py-6 border-t border-stone-200 dark:border-stone-800 text-center text-xs text-stone-500">
        © {new Date().getFullYear()} Trung tâm Giáo dục Bùi Hoàng (BH-EDU).
      </footer>
    </div>
  );
}

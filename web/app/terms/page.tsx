import Link from 'next/link';
import PublicHeader from '@/components/PublicHeader';
import { ArrowLeft, FileText } from 'lucide-react';

export default function TermsPage() {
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
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-stone-900 dark:text-white">
                Điều khoản Sử dụng
              </h1>
              <p className="text-xs text-stone-500 mt-0.5">
                Cập nhật lần cuối: 01/01/2027 • Trung tâm Giáo dục Bùi Hoàng (BH-EDU)
              </p>
            </div>
          </div>

          <div className="space-y-5 text-sm leading-relaxed text-stone-700 dark:text-stone-300">
            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                1. Tài khoản truy cập cổng thông tin
              </h2>
              <p>
                Tài khoản BH-EDU được cấp hoặc phê duyệt bởi Trung tâm Giáo dục Bùi Hoàng dành cho
                cán bộ, giáo viên, gia sư, phụ huynh và học sinh. Người dùng có trách nhiệm bảo mật
                mật khẩu và thông báo ngay khi phát hiện dấu hiệu truy cập trái phép.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                2. Sử dụng tính năng học tập &amp; học vụ
              </h2>
              <p>
                Dữ liệu thời khóa biểu, điểm danh, điểm số, nhận xét buổi học và đơn xin nghỉ phép
                trên hệ thống chỉ phục vụ mục đích theo dõi và trao đổi học vụ giữa Trung tâm và gia
                đình học sinh.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                3. Phiếu báo học phí &amp; Biên nhận nội bộ
              </h2>
              <p>
                Các phiếu báo học phí, mã VietQR và biên nhận hiển thị trên website hoặc ứng dụng
                BH-EDU là <strong>chứng từ đối soát nội bộ</strong> giữa Trung tâm và phụ huynh/học
                sinh, <strong>không thay thế hóa đơn điện tử (HĐĐT)</strong> theo quy định tại Nghị
                định 123/2020/NĐ-CP.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-bold text-stone-900 dark:text-white">
                4. Thông tin liên hệ
              </h2>
              <p>
                Mọi thắc mắc về điều khoản sử dụng xin liên hệ tại địa chỉ 76 Ngô Quyền, TP. Thủ
                Đức, TP. Hồ Chí Minh, email{' '}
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

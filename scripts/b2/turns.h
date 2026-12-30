// Local Apple Clang build without OpenMP. Only independent turn representatives
// run concurrently. The caller folds the results in the original order.
#include <atomic>
#include <cstdlib>
#include <pthread.h>
template<class Visit>
static void parallel_turns(int count, Visit &visit) {
    struct Work {
        std::atomic<int> next{0};
        int count;
        Visit &visit;
    } work{{0}, count, visit};
    auto worker = [](void *raw) -> void * {
        auto &w = *static_cast<Work *>(raw);
        for (;;) {
            int j = w.next.fetch_add(1, std::memory_order_relaxed);
            if (j >= w.count) return nullptr;
            w.visit(j);
        }
    };
    pthread_attr_t attr;
    if (pthread_attr_init(&attr) || pthread_attr_setstacksize(&attr, 4 << 20)) std::abort();
    pthread_t peers[3];
    for (auto &p : peers)
        if (pthread_create(&p, &attr, worker, &work)) std::abort();
    pthread_attr_destroy(&attr);
    worker(&work);
    for (auto p : peers)
        if (pthread_join(p, nullptr)) std::abort();
}

// Locking shared state that survives a panic. A thread that panics while holding a std mutex poisons it, and
// `.lock().expect(...)` then panics in every later caller: one bad compile would turn every following command
// into a panic until the app restarts. These helpers take the lock either way, and either keep the state as it
// was (when every write to it leaves it whole) or reset it first (when a write cut short can leave it
// inconsistent), then clear the poison so the next caller takes the normal path.

use std::sync::{Mutex, MutexGuard};

/// Locks `mutex`, keeping its state when a panicking holder poisoned it. For state whose every update leaves it
/// valid, such as a cache of whole entries.
pub fn lock_or_recover<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
  lock_or_reset(mutex, |_| {})
}

/// Locks `mutex`, running `reset` on its state first when a panicking holder poisoned it. For state an update
/// cut short can leave inconsistent.
pub fn lock_or_reset<T>(mutex: &Mutex<T>, reset: impl FnOnce(&mut T)) -> MutexGuard<'_, T> {
  match mutex.lock() {
    Ok(guard) => guard,
    Err(poisoned) => {
      let mut guard = poisoned.into_inner();
      reset(&mut guard);
      mutex.clear_poison();
      guard
    }
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  /// Poisons `mutex` the way a real failure does: a thread panics while holding it.
  fn poison<T: Send>(mutex: &Mutex<T>) {
    let outcome = std::thread::scope(|scope| {
      scope
        .spawn(|| {
          let _guard = mutex.lock();
          panic!("a holder panicked on purpose");
        })
        .join()
    });
    assert!(outcome.is_err());
    assert!(mutex.is_poisoned());
  }

  #[test]
  fn recovers_a_poisoned_lock_keeping_its_state() {
    let mutex = Mutex::new(vec![1, 2, 3]);
    poison(&mutex);
    assert_eq!(*lock_or_recover(&mutex), vec![1, 2, 3]);
    assert!(!mutex.is_poisoned());
  }

  #[test]
  fn resets_a_poisoned_lock_before_handing_it_out() {
    let mutex = Mutex::new(vec![1, 2, 3]);
    poison(&mutex);
    let guard = lock_or_reset(&mutex, |values| values.clear());
    assert!(guard.is_empty());
    drop(guard);
    assert!(!mutex.is_poisoned());
  }

  #[test]
  fn leaves_a_healthy_lock_untouched() {
    let mutex = Mutex::new(7);
    let guard = lock_or_reset(&mutex, |value| *value = 0);
    assert_eq!(*guard, 7);
  }
}

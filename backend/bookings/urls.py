from rest_framework.routers import SimpleRouter
from .views import CustomerBookingViewSet

router = SimpleRouter()
router.register("bookings", CustomerBookingViewSet, basename="booking") # prefix, ViewSet class, basename (can be used to extract urls from names in reverse())

urlpatterns = router.urls
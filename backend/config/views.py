from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import AllowAny

@api_view(["GET"])
@permission_classes([AllowAny])
def homepage(request):
    return Response(data={"detail": "Welcome to RowZero."}, status=status.HTTP_200_OK)

@api_view(["GET"])
@permission_classes([AllowAny])
def health(request):
    return Response(
        data={
            "Server Running": True,
            "API Status": "Healthy"
        },
        status=status.HTTP_200_OK
    )
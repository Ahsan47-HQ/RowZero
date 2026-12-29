from django.contrib.auth.base_user import BaseUserManager

# the manager is the entry point for asking Django to create or find rows in a table
# for eg: in User.objects.all() - objects is the manager
# by default it uses username and password, but here we use email and password,
# thus, we have to define our own manager (edit some functionality of the BaseUserManager)

class UserManager(BaseUserManager):

    def create_user(self,email,password=None,**extra_fields):
        if not email:
            raise ValueError("An email Address is required")

        email = self.normalize_email(email)
        user = self.model(email=email,**extra_fields)
        user.set_password(password) # hashes the password 
        user.save(using=self._db)

        return user

    def create_superuser(self,email,password=None, **extra_fields):
        extra_fields.setdefault("is_staff",True)
        extra_fields.setdefault("is_superuser",True)

        if extra_fields["is_staff"] is not True:
            raise ValueError("A superuser must have is_staff=True.")
        if extra_fields["is_superuser"] is not True:
            raise ValueError("A superuser must have is_superuser=True.")

        return self.create_user(email,password,**extra_fields)
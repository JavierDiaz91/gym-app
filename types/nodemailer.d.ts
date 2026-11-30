declare module "nodemailer" {
  const nodemailer: {
    createTransport(options: {
      host: string;
      port: number;
      secure: boolean;
      auth: {
        user: string;
        pass: string;
      };
    }): {
      sendMail(options: {
        from: string;
        to: string;
        subject: string;
        text: string;
        replyTo?: string;
        html?: string;
      }): Promise<unknown>;
    };
  };

  export default nodemailer;
}
const user_login = async(req , res , next ) => {
    try {
        if (req.session.user) {}
        else{
            res.redirect("/login")
        }
        next()
    } catch (error) {
        console.log(error);
    }
}

const user_logout =async (req , res ,next) => {
    try {
        if (req.session.user) {
            res.redirect("/home")
        }
        next()
    } catch (error) {
        console.log(error);
    }
}

module.exports={user_login , user_logout}